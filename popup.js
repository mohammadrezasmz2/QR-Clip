"use strict";

// QR Clip — popup logic. Pure local, no network calls.
// (The optional two-way page, link.js, is the only part that can use the network.)

(function () {
  const textEl = document.getElementById("text");
  const countEl = document.getElementById("count");
  const clearEl = document.getElementById("clear");
  const stageEl = document.getElementById("stage");
  const canvas = document.getElementById("canvas");
  const echoEl = document.getElementById("echo");
  const saveEl = document.getElementById("save");
  const copyEl = document.getElementById("copy");

  const MAX = 2000;
  const SIZE = 240; // canvas pixel size
  const ctx = canvas.getContext("2d");

  let debounceId = null;
  let copyResetId = null;

  // qrcode-generator exposes a global `qrcode`. UTF-8 byte encoding is
  // already wired in by the bundled UTF8 add-on, so non-Latin text
  // (e.g. Persian) encodes correctly.

  function chooseErrorLevel(len) {
    // Higher correction is more robust but holds less data.
    if (len <= 120) return "H";
    if (len <= 400) return "Q";
    if (len <= 900) return "M";
    return "L";
  }

  function drawModules(qr) {
    const moduleCount = qr.getModuleCount();
    const quiet = 4; // quiet-zone modules around the code
    const total = moduleCount + quiet * 2;
    const cell = SIZE / total;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, SIZE, SIZE);

    ctx.fillStyle = "#15171c";
    for (let r = 0; r < moduleCount; r++) {
      for (let c = 0; c < moduleCount; c++) {
        if (qr.isDark(r, c)) {
          const x = Math.round((c + quiet) * cell);
          const y = Math.round((r + quiet) * cell);
          const w = Math.round((c + quiet + 1) * cell) - x;
          const h = Math.round((r + quiet + 1) * cell) - y;
          ctx.fillRect(x, y, w, h);
        }
      }
    }
  }

  function setState(state) {
    stageEl.setAttribute("data-state", state);
    const ready = state === "ready";
    saveEl.disabled = !ready;
    copyEl.disabled = !ready;
  }

  function render() {
    const text = textEl.value;
    countEl.textContent = text.length + " / " + MAX;

    if (!text.trim()) {
      echoEl.textContent = "";
      setState("empty");
      return;
    }

    try {
      const qr = qrcode(0, chooseErrorLevel(text.length)); // 0 = auto type
      qr.addData(text);
      qr.make();
      drawModules(qr);

      echoEl.textContent = text.replace(/\s+/g, " ").trim();
      // Re-trigger the scan-line animation on each fresh render.
      setState("loading");
      // Force reflow so the animation restarts.
      void stageEl.offsetWidth;
      setState("ready");
    } catch (err) {
      echoEl.textContent = "";
      setState("error");
    }
  }

  function scheduleRender() {
    if (debounceId) clearTimeout(debounceId);
    debounceId = setTimeout(render, 120);
  }

  // ---- Save QR as PNG (offline, no permissions) ----
  function saveImage() {
    if (stageEl.getAttribute("data-state") !== "ready") return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = "qr-clip.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ---- Copy the source text to the desktop clipboard ----
  async function copyText() {
    const text = textEl.value;
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      // Fallback for environments without async clipboard.
      textEl.select();
      document.execCommand("copy");
      window.getSelection().removeAllRanges();
    }
    copyEl.textContent = "Copied";
    copyEl.classList.add("done");
    if (copyResetId) clearTimeout(copyResetId);
    copyResetId = setTimeout(() => {
      copyEl.textContent = "Copy text";
      copyEl.classList.remove("done");
    }, 1400);
  }

  // ---- events ----
  textEl.addEventListener("input", scheduleRender);
  clearEl.addEventListener("click", () => {
    textEl.value = "";
    textEl.focus();
    render();
  });
  saveEl.addEventListener("click", saveImage);
  copyEl.addEventListener("click", copyText);

  // initial paint
  render();
})();
