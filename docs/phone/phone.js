"use strict";

// QR Clip — phone side.
//  * Opened from the pairing QR (#k=…): send and receive over the encrypted relay.
//  * Opened without it: turn text into a QR for the computer's webcam (no network).

(function () {
  const STORE = "qrclip-secret";
  const $ = (id) => document.getElementById(id);
  const textEl = $("text");
  const sendEl = $("send");

  let link = null;
  let secret = new URLSearchParams(location.hash.slice(1)).get("k");

  // Keep the secret out of the address bar and history once read.
  try {
    if (QRClipRelay.isSecret(secret)) sessionStorage.setItem(STORE, secret);
    else secret = sessionStorage.getItem(STORE);
    if (location.hash) history.replaceState(null, "", location.pathname);
  } catch (e) { /* private mode: keep the fragment */ }

  const paired = QRClipRelay.isSecret(secret);
  let ready = false;

  function status(id, message, kind) {
    $(id).textContent = message;
    $(id).className = "status" + (kind ? " " + kind : "");
  }

  function updateSend() {
    sendEl.disabled = !textEl.value.trim() || (paired && !link);
  }

  async function send() {
    const text = textEl.value;
    if (!text.trim()) return;
    if (!paired) {
      try {
        QRClipUI.drawQR($("out-canvas"), text);
        $("out-canvas").hidden = false;
        status("send-status", "Show this to the computer's webcam.");
      } catch (err) {
        $("out-canvas").hidden = true;
        status("send-status", "Too long for one QR code. Shorten the text.", "bad");
      }
      return;
    }
    sendEl.disabled = true;
    status("send-status", "Sending…");
    try {
      await link.send("text", text);
      status("send-status", "Sent", "ok");
      textEl.value = "";
    } catch (err) {
      status("send-status", QRClipUI.sendError(err), "bad");
    }
    updateSend();
  }

  textEl.addEventListener("input", () => {
    $("out-canvas").hidden = true;
    updateSend();
  });
  sendEl.addEventListener("click", send);

  async function start() {
    if (!paired) {
      $("compose-title").textContent = "Make a QR for the computer";
      sendEl.textContent = "Show as QR";
      $("inbox").hidden = true;
      status("status", "Webcam mode. To link without a webcam, scan the code on the computer.");
      return;
    }
    let hello = false;
    link = await QRClipRelay.connect(secret, "phone", {
      status(state) {
        if (state === "offline") status("status", "Connection lost. Retrying…", "bad");
        else if (state === "open") {
          status("status", ready ? "Computer connected" : "Waiting for the computer…", ready ? "ok" : "");
          if (!hello && link) sayHello();
        } else status("status", "Connecting…");
      },
      message(data) {
        ready = true;
        status("status", "Computer connected", "ok");
        if (data.type === "text") {
          QRClipUI.addReceived($("received"), data.text);
          $("nothing").hidden = true;
        }
        if (data.type === "file") {
          QRClipUI.addReceivedFile($("received"), data);
          $("nothing").hidden = true;
        }
      }
    });
    function sayHello() {
      hello = true;
      link.send("hello").catch((err) => {
        hello = false;
        status("status", QRClipUI.sendError(err), "bad");
      });
    }
    sayHello();
    updateSend();
    // Phones suspend background tabs; reconnect on return.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) link.reopen();
    });
  }

  // ---- files and photos (only when paired with the computer) ----
  async function sendFiles(files) {
    if (!link) {
      status("file-status", "Not connected yet. Try again in a moment.", "bad");
      return;
    }
    const list = Array.from(files);
    for (let i = 0; i < list.length; i++) {
      status("file-status", "Sending " + list[i].name + (list.length > 1 ? " (" + (i + 1) + "/" + list.length + ")" : "") + "…");
      try {
        await link.sendFile(list[i]);
      } catch (err) {
        status("file-status", list[i].name + ": " + QRClipUI.fileError(err), "bad");
        return;
      }
    }
    status("file-status", list.length > 1 ? list.length + " files sent" : "Sent", "ok");
  }

  $("file-box").hidden = !paired;
  $("file").addEventListener("change", () => {
    const files = $("file").files;
    if (files.length) sendFiles(files).finally(() => { $("file").value = ""; });
  });

  // ---- files over a looping QR sequence (webcam mode, not paired) ----
  let stopScan = null;
  function endScan(message, kind) {
    if (stopScan) stopScan();
    stopScan = null;
    $("scan").textContent = "Scan codes";
    status("scan-status", message, kind);
  }
  function showReceived() {
    $("inbox").hidden = false;
    $("nothing").hidden = true;
  }
  const takeAnim = QRClipAnim.collector(
    (p) => {
      if (p.error) status("scan-status", "A part was damaged. Collecting again…", "bad");
      else status("scan-status", "Receiving file: " + p.got + " / " + p.total + " parts" +
        (p.missing ? " — " + p.missing + " missing, keep pointing at the screen" : ""));
    },
    (data) => {
      showReceived();
      QRClipUI.addReceivedFile($("received"), data);
    }
  );

  async function startScan() {
    status("scan-status", "Opening camera…");
    $("scan").textContent = "Stop";
    try {
      stopScan = await QRClipAnim.scan($("scan-video"), async (value) => {
        const result = await takeAnim(value);
        if (result === "file") endScan("File received.", "ok");
        if (result === false) {
          showReceived();
          QRClipUI.addReceived($("received"), value);
          endScan("Got it — see below.", "ok");
        }
      });
      status("scan-status", "Point the camera at the computer's screen.");
    } catch (err) {
      stopScan = null;
      endScan(err.name === "NotAllowedError" ? "Camera access was blocked. Allow it in the browser settings." : "Could not start the camera.", "bad");
    }
  }

  if (!paired) {
    QRClipAnim.mountSender();
    $("anim-box").hidden = false;
    $("scan-card").hidden = false;
  }
  $("scan").addEventListener("click", () => {
    if (stopScan) endScan("");
    else startScan();
  });

  // A new pairing code opened in this same tab only changes the fragment.
  window.addEventListener("hashchange", () => location.reload());
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  start();
})();
