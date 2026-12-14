"use strict";

// QR Clip link — end-to-end encrypted two-way text channel over a public relay.
// The pairing secret travels only inside the QR code (URL fragment).
// The relay sees ciphertext, timing and IP addresses, never the text.
// NOTE: docs/phone/relay.js must stay byte-identical to lib/relay.js.

(function (root) {
  const SERVER = "https://ntfy.sh";
  const CHUNK = 3500; // ntfy turns bodies over 4096 bytes into attachments
  const MAX_FILE = 15 * 1024 * 1024 - 64; // ntfy.sh attachment limit, minus encryption overhead
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function toB64(bytes) {
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function fromB64(str) {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  }

  const newSecret = () => toB64(crypto.getRandomValues(new Uint8Array(16)));
  const isSecret = (s) => /^[A-Za-z0-9_-]{22}$/.test(s || "");

  async function derive(secret) {
    const base = await crypto.subtle.importKey("raw", fromB64(secret), "HKDF", false, ["deriveBits", "deriveKey"]);
    const params = (info) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("qr-clip-v1"), info: enc.encode(info) });
    const topicBits = await crypto.subtle.deriveBits(params("topic"), base, 128);
    const key = await crypto.subtle.deriveKey(params("key"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const hex = Array.from(new Uint8Array(topicBits), (b) => b.toString(16).padStart(2, "0")).join("");
    return { key, topic: "qrclip-" + hex };
  }

  // ---- relay requests: one short wait-and-retry on "too many requests", and
  // the relay's own reason (plus today's allowance) when it still refuses.
  async function relayError(res) {
    let info = {};
    try { info = await res.json(); } catch (e) { info = {}; }
    const err = new Error(res.status === 429 ? "rate-limit" : res.status === 413 ? "too-big" : "relay-" + res.status);
    err.detail = typeof info.error === "string" ? info.error : "";
    if (res.status === 429) {
      try {
        const account = await (await fetch(SERVER + "/v1/account")).json();
        if (account.stats) err.resetAt = account.stats.reset_at * 1000;
      } catch (e) { /* no extra detail */ }
    }
    return err;
  }

  async function relayPost(target, body) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(target, { method: "POST", body });
      if (res.ok) return res;
      const wait = Number(res.headers.get("retry-after")) || (attempt === 0 ? 5 : 0);
      if (res.status === 429 && attempt < 2 && wait > 0 && wait <= 20) {
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        continue;
      }
      throw await relayError(res);
    }
  }

  let limitsRequest = null;
  function pieceSize() {
    if (!limitsRequest) {
      limitsRequest = fetch(SERVER + "/v1/account").then((r) => r.json())
        .then((a) => (a.limits && a.limits.attachment_file_size) || 2097152)
        .catch(() => 2097152);
    }
    return limitsRequest.then((size) => Math.max(65536, size - 64));
  }

  // role: "pc" or "phone". on: { message(data), status(state) }
  async function connect(secret, role, on) {
    const { key, topic } = await derive(secret);
    const peer = role === "pc" ? "phone" : "pc";
    const url = SERVER + "/" + topic;
    const parts = new Map();
    const seen = new Set();

    async function send(type, text) {
      const id = newSecret();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const plain = enc.encode(JSON.stringify({ id, type, text: text || "", ts: Date.now() }));
      const sealed = new Uint8Array(await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: enc.encode(role) }, key, plain));
      const packed = new Uint8Array(iv.length + sealed.length);
      packed.set(iv);
      packed.set(sealed, iv.length);
      const body = toB64(packed);
      const total = Math.ceil(body.length / CHUNK);
      for (let i = 0; i < total; i++) {
        await relayPost(url, ["QC1", role, id, i, total, body.slice(i * CHUNK, (i + 1) * CHUNK)].join("."));
      }
    }

    async function receive(raw) {
      const [tag, from, id, index, total, chunk] = String(raw).split(".");
      const i = Number(index);
      const n = Number(total);
      if (tag !== "QC1" || from !== peer || seen.has(id) || !(n >= 1 && n <= 8 && i >= 0 && i < n)) return;
      const slot = parts.get(id) || new Array(n).fill(null);
      slot[i] = chunk;
      parts.set(id, slot);
      if (slot.includes(null)) return;
      parts.delete(id);
      seen.add(id);
      try {
        const packed = fromB64(slot.join(""));
        const plain = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: packed.subarray(0, 12), additionalData: enc.encode(peer) }, key, packed.subarray(12));
        const data = JSON.parse(dec.decode(plain));
        if (data.id === id) on.message(data);
      } catch (e) {
        // Not produced with our key: ignore.
      }
    }

    // ---- files: encrypted bytes go up as an ntfy attachment; name/type travel
    // encrypted in the message text. ntfy.sh keeps attachments for about 3 hours.
    async function seal(bytes, aad) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, bytes));
      const packed = new Uint8Array(12 + sealed.length);
      packed.set(iv);
      packed.set(sealed, 12);
      return packed;
    }

    async function unseal(packed, aad) {
      return new Uint8Array(await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: packed.subarray(0, 12), additionalData: enc.encode(aad) }, key, packed.subarray(12)));
    }

    // Files go up in pieces no larger than the relay's per-file limit (2 MB on
    // ntfy.sh without an account); each piece is encrypted on its own.
    async function sendFile(file) {
      if (file.size > MAX_FILE) throw new Error("too-big");
      const id = newSecret();
      const meta = { id, type: "file", name: file.name || "file", mime: file.type || "", size: file.size, ts: Date.now() };
      const head = toB64(await seal(enc.encode(JSON.stringify(meta)), role + ".meta." + id));
      const bytes = new Uint8Array(await file.arrayBuffer());
      const piece = await pieceSize();
      const total = Math.max(1, Math.ceil(bytes.length / piece));
      for (let i = 0; i < total; i++) {
        const body = await seal(bytes.subarray(i * piece, (i + 1) * piece), role + ".file." + id + "." + i);
        const query = "?filename=" + id + "-" + i + ".bin&message=" + ["QC1F", role, id, i, total, head].join(".");
        // A typeless Blob keeps this a simple CORS request (no preflight).
        await relayPost(url + query, new Blob([body]));
      }
    }

    const fileParts = new Map();
    async function receiveFile(msg) {
      const [tag, from, id, index, count, head] = String(msg.message).split(".");
      const i = Number(index);
      const n = Number(count);
      const link = msg.attachment && msg.attachment.url;
      if (tag !== "QC1F" || from !== peer || seen.has(id) || !(n >= 1 && n <= 64 && i >= 0 && i < n) ||
        typeof link !== "string" || !link.startsWith(SERVER + "/file/")) return;
      try {
        let entry = fileParts.get(id);
        if (!entry) {
          const meta = JSON.parse(dec.decode(await unseal(fromB64(head), peer + ".meta." + id)));
          if (meta.id !== id) return;
          entry = { meta, pieces: new Array(n).fill(null), got: 0 };
          fileParts.set(id, entry);
        }
        if (entry.pieces[i]) return;
        const res = await fetch(link);
        if (!res.ok) { // expired on the relay
          fileParts.delete(id);
          seen.add(id);
          return on.message({ ...entry.meta, blob: null });
        }
        entry.pieces[i] = await unseal(new Uint8Array(await res.arrayBuffer()), peer + ".file." + id + "." + i);
        if (++entry.got < n) return;
        fileParts.delete(id);
        seen.add(id);
        on.message({ ...entry.meta, blob: new Blob(entry.pieces, { type: entry.meta.mime }) });
      } catch (e) {
        // Not produced with our key: ignore.
      }
    }

    // since=all replays messages sent while a phone was asleep; `seen` dedupes.
    let source = null;
    let queue = Promise.resolve();
    function open() {
      if (source) source.close();
      on.status("connecting");
      source = new EventSource(url + "/sse?since=all");
      source.onopen = () => on.status("open");
      source.onerror = () => on.status("offline");
      source.onmessage = (event) => {
        let msg;
        try { msg = JSON.parse(event.data); } catch (e) { return; }
        if (msg.event === "message" && msg.attachment) queue = queue.then(() => receiveFile(msg));
        else if (msg.event === "message") queue = queue.then(() => receive(msg.message));
      };
    }
    open();

    return { send, sendFile, reopen: open, close: () => source.close() };
  }

  root.QRClipRelay = { connect, newSecret, isSecret, MAX_FILE };
})(globalThis);
