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
        const res = await fetch(url, {
          method: "POST",
          body: ["QC1", role, id, i, total, body.slice(i * CHUNK, (i + 1) * CHUNK)].join(".")
        });
        if (!res.ok) throw new Error(res.status === 429 ? "rate-limit" : "relay-" + res.status);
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

    async function sendFile(file) {
      if (file.size > MAX_FILE) throw new Error("too-big");
      const id = newSecret();
      const meta = { id, type: "file", name: file.name || "file", mime: file.type || "", size: file.size, ts: Date.now() };
      const head = toB64(await seal(enc.encode(JSON.stringify(meta)), role + ".meta." + id));
      const body = await seal(new Uint8Array(await file.arrayBuffer()), role + ".file." + id);
      const query = "?filename=" + id + ".bin&message=" + ["QC1F", role, id, head].join(".");
      // A typeless Blob keeps this a simple CORS request (no preflight).
      const res = await fetch(url + query, { method: "POST", body: new Blob([body]) });
      if (!res.ok) throw new Error(res.status === 429 ? "rate-limit" : res.status === 413 ? "too-big" : "relay-" + res.status);
    }

    async function receiveFile(msg) {
      const [tag, from, id, head] = String(msg.message).split(".");
      const link = msg.attachment && msg.attachment.url;
      if (tag !== "QC1F" || from !== peer || seen.has(id) || typeof link !== "string" || !link.startsWith(SERVER + "/file/")) return;
      seen.add(id);
      try {
        const meta = JSON.parse(dec.decode(await unseal(fromB64(head), peer + ".meta." + id)));
        if (meta.id !== id) return;
        const res = await fetch(link);
        if (!res.ok) return on.message({ ...meta, blob: null }); // expired
        const bytes = await unseal(new Uint8Array(await res.arrayBuffer()), peer + ".file." + id);
        on.message({ ...meta, blob: new Blob([bytes], { type: meta.mime }) });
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
