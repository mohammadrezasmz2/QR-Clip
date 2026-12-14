"use strict";

// QR Clip — computer side of two-way transfer.
//  * link mode: phone scans a pairing QR; text goes through the encrypted relay.
//  * cam mode: the webcam reads the phone's QR; nothing uses the network.

(function () {
  const PHONE_URL = "https://mohammadrezasmz2.github.io/QR-Clip/phone/";
  const STORE = "qrclip-secret";
  const $ = (id) => document.getElementById(id);
  const textEl = $("text");
  const sendEl = $("send");
  const video = $("video");

  let mode = "link";
  let link = null;
  let generation = 0;
  let paired = false;
  let welcomeTimer = null;
  let stream = null;
  let cameraRequest = 0;

  function status(id, message, kind) {
    $(id).textContent = message;
    $(id).className = "status" + (kind ? " " + kind : "");
  }

  function updateSend() {
    sendEl.disabled = !textEl.value.trim() || (mode === "link" && !paired);
  }

  function received(text) {
    QRClipUI.addReceived($("received"), text);
    $("nothing").hidden = true;
  }

  // ---- link mode ----
  function loadSecret() {
    try { return sessionStorage.getItem(STORE); } catch (e) { return null; }
  }

  async function startLink(fresh) {
    const mine = ++generation;
    if (link) link.close();
    link = null;
    paired = false;
    updateSend();

    let secret = fresh ? null : loadSecret();
    if (!QRClipRelay.isSecret(secret)) secret = QRClipRelay.newSecret();
    try { sessionStorage.setItem(STORE, secret); } catch (e) { /* reload re-pairs */ }
    QRClipUI.drawQR($("pair-canvas"), PHONE_URL + "#k=" + secret);

    const next = await QRClipRelay.connect(secret, "pc", {
      status(state) {
        if (mine !== generation) return;
        if (state === "offline") status("link-status", "Can't reach the relay. Retrying…", "bad");
        else if (state === "open") status("link-status", paired ? "Phone connected" : "Waiting for your phone…", paired ? "ok" : "");
        else status("link-status", "Connecting…");
      },
      message(data) {
        if (mine !== generation) return;
        paired = true;
        status("link-status", "Phone connected", "ok");
        updateSend();
        if (data.type === "hello") {
          // Replayed hellos arrive in a burst: answer once (the relay is rate limited).
          clearTimeout(welcomeTimer);
          welcomeTimer = setTimeout(() => next.send("welcome").catch(() => {}), 400);
        }
        if (data.type === "text") received(data.text);
        if (data.type === "file") receivedFile(data);
      }
    });
    if (mine !== generation) next.close();
    else link = next;
  }

  // ---- webcam mode ----
  function stopCamera() {
    cameraRequest++;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    $("camera").textContent = "Start camera";
  }

  // Native detector where Chrome has one, bundled jsQR elsewhere (e.g. Windows).
  async function makeDecoder() {
    if ("BarcodeDetector" in window) {
      try {
        if ((await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
          const detector = new BarcodeDetector({ formats: ["qr_code"] });
          return async (source) => {
            const found = await detector.detect(source);
            return found.length ? found[0].rawValue : "";
          };
        }
      } catch (e) { /* fall through to jsQR */ }
    }
    const frame = document.createElement("canvas");
    const ctx = frame.getContext("2d", { willReadFrequently: true });
    return async (source) => {
      frame.width = source.videoWidth;
      frame.height = source.videoHeight;
      ctx.drawImage(source, 0, 0);
      const image = ctx.getImageData(0, 0, frame.width, frame.height);
      const code = jsQR(image.data, image.width, image.height);
      if (!code) return "";
      return new TextDecoder().decode(Uint8Array.from(code.binaryData));
    };
  }

  async function startCamera() {
    stopCamera();
    const mine = cameraRequest;
    status("cam-status", "Opening camera…");
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (mine !== cameraRequest) {
        opened.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = opened;
      video.srcObject = stream;
      video.hidden = false;
      $("camera").textContent = "Stop camera";
      await video.play();
      const decode = await makeDecoder();
      status("cam-status", "Hold the phone's QR in front of the camera.");
      while (mine === cameraRequest) {
        const value = video.videoWidth ? await decode(video) : "";
        if (mine !== cameraRequest) return;
        if (value && QRClipAnim.isFrame(value)) {
          if (await takeFrame(value)) return;
        } else if (value) {
          received(value);
          stopCamera();
          status("cam-status", "Got it — see below.", "ok");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, receivingFile ? 20 : 150));
      }
    } catch (err) {
      if (mine !== cameraRequest) return;
      stopCamera();
      const message = err.name === "NotFoundError"
        ? "No webcam found. Use the “No webcam” tab."
        : err.name === "NotAllowedError"
          ? "Camera access was blocked. Allow it from the address bar."
          : "Could not start the camera.";
      status("cam-status", message, "bad");
    }
  }

  // ---- shared ----
  function setMode(next) {
    mode = next;
    $("panel-link").hidden = mode !== "link";
    $("panel-cam").hidden = mode !== "cam";
    $("tab-link").setAttribute("aria-selected", String(mode === "link"));
    $("tab-cam").setAttribute("aria-selected", String(mode === "cam"));
    sendEl.textContent = mode === "link" ? "Send" : "Show as QR";
    $("out-canvas").hidden = true;
    status("send-status", "");
    status("cam-status", "");
    // Offline mode really is offline: drop the relay connection.
    if (mode === "cam") {
      generation++;
      if (link) link.close();
      link = null;
      paired = false;
    } else {
      stopCamera();
      startLink(false);
    }
    updateSend();
  }

  async function send() {
    const text = textEl.value;
    if (!text.trim()) return;
    if (mode === "cam") {
      try {
        QRClipUI.drawQR($("out-canvas"), text);
        $("out-canvas").hidden = false;
        status("send-status", "Scan this with your phone.");
      } catch (err) {
        $("out-canvas").hidden = true;
        status("send-status", "Too long for one QR code. Shorten the text.", "bad");
      }
      return;
    }
    if (!link) return;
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

  $("tab-link").addEventListener("click", () => { if (mode !== "link") setMode("link"); });
  $("tab-cam").addEventListener("click", () => { if (mode !== "cam") setMode("cam"); });
  $("renew").addEventListener("click", () => startLink(true));
  $("camera").addEventListener("click", () => {
    if (stream) {
      stopCamera();
      status("cam-status", "");
    } else {
      startCamera();
    }
  });
  textEl.addEventListener("input", () => {
    $("out-canvas").hidden = true;
    updateSend();
  });
  sendEl.addEventListener("click", send);

  // ---- files and photos (internet tab only) ----
  function receivedFile(data) {
    QRClipUI.addReceivedFile($("received"), data);
    $("nothing").hidden = true;
  }

  async function sendFiles(files) {
    if (mode !== "link" || !link || !paired) {
      status("file-status", "Scan the code with your phone first.", "bad");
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

  function showFileBox(visible) {
    $("file-box").hidden = !visible;
    $("file-note").hidden = visible;
  }

  $("file").addEventListener("change", () => {
    const files = $("file").files;
    if (files.length) sendFiles(files).finally(() => { $("file").value = ""; });
  });
  $("tab-link").addEventListener("click", () => showFileBox(true));
  $("tab-cam").addEventListener("click", () => showFileBox(false));

  // ---- files over a looping QR sequence (webcam tab, no network) ----
  let receivingFile = false;
  const takeAnim = QRClipAnim.collector(
    (p) => {
      receivingFile = true;
      if (p.error) status("cam-status", "A part was damaged. Collecting again…", "bad");
      else status("cam-status", "Receiving file: " + p.got + " / " + p.total + " parts" +
        (p.missing ? " — " + p.missing + " missing, keep the codes in view" : ""));
    },
    (data) => { receivedFile(data); }
  );

  async function takeFrame(value) {
    if ((await takeAnim(value)) !== "file") return false;
    receivingFile = false;
    stopCamera();
    status("cam-status", "File received and saved to Downloads.", "ok");
    return true;
  }

  const animSender = QRClipAnim.mountSender();
  $("tab-cam").addEventListener("click", () => { $("anim-box").hidden = false; });
  $("tab-link").addEventListener("click", () => {
    animSender.stop();
    $("anim-box").hidden = true;
  });

  QRClipUI.drawQR($("help-canvas"), PHONE_URL);
  startLink(false);
})();
