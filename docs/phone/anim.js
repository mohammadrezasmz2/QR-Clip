"use strict";

// QR Clip — files and photos as a looping sequence of QR codes (webcam tab, no network).
// The sender repeats the sequence until stopped, shuffled after the first pass, so parts
// the camera missed come round again. The receiver keeps every part it has read and
// saves the file once all parts are in and the checksum matches.
// NOTE: docs/phone/anim.js must stay byte-identical to lib/anim.js.

(function (root) {
  const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"; // QR alphanumeric set
  const FRAME = /^QCF:([0-9A-Z]{4}):(\d{1,6}):(\d{1,6}):(.*)$/;
  const MAX_SIZE = 1024 * 1024;
  const DENSITY = { low: 200, medium: 400, high: 800 }; // file bytes per code
  const SPEED = { slow: 3, normal: 6, fast: 10 }; // codes per second
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // Base45 (RFC 9285): fits QR alphanumeric mode, ~30% denser than Base64 in byte mode.
  function b45encode(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 2) {
      if (i + 1 < bytes.length) {
        const n = bytes[i] * 256 + bytes[i + 1];
        out += B45[n % 45] + B45[Math.floor(n / 45) % 45] + B45[Math.floor(n / 2025)];
      } else {
        out += B45[bytes[i] % 45] + B45[Math.floor(bytes[i] / 45)];
      }
    }
    return out;
  }

  function b45decode(str) {
    const out = [];
    for (let i = 0; i < str.length; i += 3) {
      const v = Array.from(str.slice(i, i + 3), (ch) => {
        const k = B45.indexOf(ch);
        if (k < 0) throw new Error("bad-part");
        return k;
      });
      if (v.length === 3) {
        const n = v[0] + v[1] * 45 + v[2] * 2025;
        if (n > 65535) throw new Error("bad-part");
        out.push(n >> 8, n & 255);
      } else if (v.length === 2) {
        const n = v[0] + v[1] * 45;
        if (n > 255) throw new Error("bad-part");
        out.push(n);
      } else {
        throw new Error("bad-part");
      }
    }
    return Uint8Array.from(out);
  }

  async function checksum(bytes) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(h.subarray(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  const isFrame = (value) => FRAME.test(String(value || ""));

  // Small files get the easiest-to-read codes; bigger ones pack more into each code.
  const pickDensity = (size) => (size <= 8000 ? "low" : "medium");

  async function makeFrames(file, density) {
    if (file.size > MAX_SIZE) throw new Error("too-big");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const per = DENSITY[density] || DENSITY[pickDensity(bytes.length)];
    const id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => B45[b % 36]).join("");
    const parts = Math.ceil(bytes.length / per);
    const total = parts + 1; // part 0 carries name, type, size and checksum
    const meta = { name: String(file.name || "file").slice(-100), mime: file.type || "", size: bytes.length, sha: await checksum(bytes) };
    const frames = ["QCF:" + id + ":0:" + total + ":" + b45encode(enc.encode(JSON.stringify(meta)))];
    for (let i = 0; i < parts; i++) {
      frames.push("QCF:" + id + ":" + (i + 1) + ":" + total + ":" + b45encode(bytes.subarray(i * per, (i + 1) * per)));
    }
    return frames;
  }

  function draw(canvas, text) {
    const qr = qrcode(0, "M");
    qr.addData(text, "Alphanumeric");
    qr.make();
    const count = qr.getModuleCount();
    const cell = Math.max(2, Math.floor(720 / (count + 8)));
    const size = (count + 8) * cell;
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + 4) * cell, (r + 4) * cell, cell, cell);
      }
    }
  }

  // First pass in order, later passes shuffled so a camera that keeps missing the same
  // rhythm still gets every part. Part 0 repeats every 15 codes.
  function passOrder(total, pass) {
    const data = [];
    for (let i = 1; i < total; i++) data.push(i);
    if (pass > 1) {
      for (let i = data.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [data[i], data[j]] = [data[j], data[i]];
      }
    }
    const order = [0];
    data.forEach((n, k) => {
      order.push(n);
      if ((k + 1) % 15 === 0 && k + 1 < data.length) order.push(0);
    });
    return order;
  }

  async function play(canvas, file, options) {
    const frames = await makeFrames(file, options.density);
    let speed = SPEED[options.speed] || SPEED.normal;
    let pass = 1;
    let order = passOrder(frames.length, 1);
    let pos = 0;
    let timer = null;
    let lock = null;
    let live = true;
    // Keep a phone screen awake while the codes play.
    async function wake() {
      try { lock = await navigator.wakeLock.request("screen"); } catch (e) { lock = null; }
    }
    const onVisible = () => { if (!document.hidden && live && "wakeLock" in navigator) wake(); };
    if ("wakeLock" in navigator) wake();
    document.addEventListener("visibilitychange", onVisible);
    function tick() {
      if (!live) return;
      if (pos >= order.length) {
        pass++;
        order = passOrder(frames.length, pass);
        pos = 0;
      }
      draw(canvas, frames[order[pos++]]);
      options.onTick({ pass, shown: pos, count: order.length, seconds: Math.ceil(order.length / speed) });
      timer = setTimeout(tick, 1000 / speed);
    }
    tick();
    return {
      setSpeed(name) { speed = SPEED[name] || speed; },
      stop() {
        live = false;
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", onVisible);
        if (lock) lock.release().catch(() => {});
      }
    };
  }

  // Returns take(value): false if value is not a file part, "part" when stored,
  // "file" when the file is complete (onFile has been called).
  function collector(onProgress, onFile) {
    const files = new Map();
    const done = new Set();
    return async function take(value) {
      const m = FRAME.exec(String(value || ""));
      if (!m) return false;
      const id = m[1];
      const index = Number(m[2]);
      const total = Number(m[3]);
      if (done.has(id) || !(total >= 1 && index < total)) return "part";
      let f = files.get(id);
      if (!f || f.total !== total) {
        f = { total, parts: new Array(total).fill(null), got: 0 };
        files.set(id, f);
      }
      if (f.parts[index] === null) {
        try { f.parts[index] = b45decode(m[4]); } catch (e) { return "part"; }
        f.got++;
      }
      onProgress({ got: f.got, total, missing: total - f.got });
      if (f.got < total) return "part";
      try {
        const meta = JSON.parse(dec.decode(f.parts[0]));
        const size = f.parts.slice(1).reduce((s, p) => s + p.length, 0);
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const p of f.parts.slice(1)) { bytes.set(p, at); at += p.length; }
        if (bytes.length !== meta.size || (await checksum(bytes)) !== meta.sha) throw new Error("mismatch");
        files.delete(id);
        done.add(id);
        onFile({ id: "qcf-" + id + "-" + meta.sha, name: meta.name, mime: meta.mime, size: meta.size, blob: new Blob([bytes], { type: meta.mime }) });
        return "file";
      } catch (e) {
        // A damaged part slipped through: start over, the loop will bring every part again.
        files.delete(id);
        onProgress({ got: 0, total, missing: total, error: true });
        return "part";
      }
    };
  }

  // Camera scanner for pages that have none of their own (the phone page).
  async function scan(video, onValue) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
    });
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    let decode = null;
    if ("BarcodeDetector" in window) {
      try {
        if ((await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
          const detector = new BarcodeDetector({ formats: ["qr_code"] });
          decode = async () => { const found = await detector.detect(video); return found.length ? found[0].rawValue : ""; };
        }
      } catch (e) { decode = null; }
    }
    if (!decode) {
      const frame = document.createElement("canvas");
      const ctx = frame.getContext("2d", { willReadFrequently: true });
      decode = async () => {
        frame.width = video.videoWidth;
        frame.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const image = ctx.getImageData(0, 0, frame.width, frame.height);
        const code = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
        return code ? dec.decode(Uint8Array.from(code.binaryData)) : "";
      };
    }
    let live = true;
    let last = "";
    (async function loop() {
      while (live) {
        let value = "";
        try { value = video.videoWidth ? await decode() : ""; } catch (e) { value = ""; }
        if (!live) break;
        if (value && value !== last) {
          last = value;
          await onValue(value);
        }
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    })();
    return function stop() {
      live = false;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      video.hidden = true;
    };
  }

  // Wires the sender controls (ids anim-file, anim-speed, anim-density, anim-canvas,
  // anim-status, anim-stop) that both pages share.
  function mountSender() {
    const $ = (id) => document.getElementById(id);
    let player = null;
    let file = null;
    let run = 0;
    function say(text, kind) {
      $("anim-status").textContent = text;
      $("anim-status").className = "status" + (kind ? " " + kind : "");
    }
    function stop() {
      run++;
      if (player) player.stop();
      player = null;
      $("anim-canvas").hidden = true;
      $("anim-stop").hidden = true;
    }
    async function start() {
      stop();
      const mine = run;
      say("Preparing codes…");
      try {
        const next = await play($("anim-canvas"), file, {
          density: $("anim-density").value,
          speed: $("anim-speed").value,
          onTick(s) {
            if (mine !== run) return;
            say("Pass " + s.pass + " · code " + s.shown + "/" + s.count + " · about " + s.seconds +
              " s per pass. Keep it in view until the other side says it has every part.");
          }
        });
        if (mine !== run) return next.stop();
        player = next;
        $("anim-canvas").hidden = false;
        $("anim-stop").hidden = false;
      } catch (err) {
        say(err.message === "too-big"
          ? "Too large for QR codes (limit 1 MB). Use the internet mode for bigger files."
          : "Could not make codes for this file.", "bad");
      }
    }
    $("anim-file").addEventListener("change", () => {
      const picked = $("anim-file").files[0];
      $("anim-file").value = "";
      if (picked) { file = picked; start(); }
    });
    $("anim-density").addEventListener("change", () => { if (player) start(); });
    $("anim-speed").addEventListener("change", () => { if (player) player.setSpeed($("anim-speed").value); });
    $("anim-stop").addEventListener("click", () => { stop(); say("Stopped."); });
    return { stop };
  }

  root.QRClipAnim = { isFrame, collector, scan, mountSender, MAX_SIZE, b45encode, b45decode };
})(globalThis);
