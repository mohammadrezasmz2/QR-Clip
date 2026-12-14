"use strict";

// Small helpers shared by the computer page and the phone page.
// NOTE: docs/phone/ui.js must stay byte-identical to lib/ui.js.

(function (root) {
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
  }

  function addReceived(list, text) {
    const item = document.createElement("li");
    const body = document.createElement("p");
    body.dir = "auto";
    body.textContent = text; // never rendered as HTML
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = "Copy";
    button.addEventListener("click", async () => {
      await copy(text);
      button.textContent = "Copied";
      setTimeout(() => { button.textContent = "Copy"; }, 1400);
    });
    item.append(body, button);
    list.prepend(item);
  }

  function drawQR(canvas, text) {
    const len = text.length;
    const qr = qrcode(0, len <= 120 ? "H" : len <= 400 ? "Q" : len <= 900 ? "M" : "L");
    qr.addData(text);
    qr.make(); // throws if the text does not fit
    const count = qr.getModuleCount();
    const cell = Math.max(3, Math.floor(480 / (count + 8)));
    const size = (count + 8) * cell;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#15171c";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + 4) * cell, (r + 4) * cell, cell, cell);
      }
    }
  }

  function sendError(err) {
    if (err.message !== "rate-limit") return "Not sent. Check the internet connection and try again.";
    const when = err.resetAt ? " Resets at " + new Date(err.resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "." : "";
    return "The relay's limit for this internet connection was reached" + (err.detail ? " (" + err.detail + ")" : "") + "." + when +
      " A VPN or iCloud Private Relay shares one address with many people: turn it off, or switch between Wi-Fi and mobile data.";
  }

  // ---- files ----
  const SAVED = "qrclip-saved";
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function safeName(name) {
    const clean = String(name || "").replace(/[\\/:*?"<>|~\u0000-\u001f]/g, "_").replace(/^[.\s]+|[.\s]+$/g, "");
    return (clean || "qr-clip-file").slice(-120);
  }

  function sizeLabel(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
    return (bytes / 1024 / 1024).toFixed(1) + " MB";
  }

  // Into the Downloads folder: chrome.downloads in the extension (no prompt),
  // a normal browser download elsewhere (Android: Downloads, iPhone: Files › Downloads).
  function saveBlob(blob, name) {
    const href = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(href), 120000);
    if (globalThis.chrome && chrome.downloads && chrome.downloads.download) {
      chrome.downloads.download({ url: href, filename: safeName(name), conflictAction: "uniquify", saveAs: false });
      return;
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = safeName(name);
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function savedIds() {
    try { return JSON.parse(sessionStorage.getItem(SAVED) || "[]"); } catch (e) { return []; }
  }

  function addReceivedFile(list, data) {
    const item = document.createElement("li");
    item.className = "file-item";
    const body = document.createElement("p");
    const name = document.createElement("bdi"); // keeps "عکس.png" from mixing with the size
    name.textContent = safeName(data.name);
    body.append(name, " · " + sizeLabel(data.size));
    item.append(body);
    if (!data.blob) {
      body.append(" — expired on the relay");
      list.prepend(item);
      return;
    }
    if (/^image\//.test(data.blob.type)) {
      const img = document.createElement("img");
      img.className = "file-thumb";
      img.alt = "";
      img.src = URL.createObjectURL(data.blob);
      item.prepend(img);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = "Save";
    button.addEventListener("click", () => {
      saveBlob(data.blob, data.name);
      button.textContent = "Saved";
    });
    item.append(button);
    list.prepend(item);
    // Save once per file, also after a reload replays it. iPhones need a tap.
    const ids = savedIds();
    if (isIOS || ids.includes(data.id)) return;
    saveBlob(data.blob, data.name);
    button.textContent = "Saved";
    try { sessionStorage.setItem(SAVED, JSON.stringify(ids.concat(data.id).slice(-200))); } catch (e) { /* ignore */ }
  }

  function fileError(err) {
    return err.message === "too-big" ? "Too large: the limit is 15 MB per file" + (err.detail ? " (" + err.detail + ")" : "") + "." : sendError(err);
  }

  root.QRClipUI = { copy, addReceived, drawQR, sendError, addReceivedFile, fileError };
})(globalThis);
