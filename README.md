<div align="center">
  <img src="icons/icon128.png" width="96" alt="QR Clip logo">
  <h1>QR Clip — Offline Text-to-QR Browser Extension</h1>
  <p><strong>Type. Scan. Copy. Go.</strong></p>
  <p>Move text from your computer to your phone — without accounts, cloud services, or an internet connection.</p>
  <p><a href="https://github.com/mohammadrezasmz2/QR-Clip/releases/download/v1.1.0/QR-Clip-v1.1.0.zip"><img src="https://img.shields.io/badge/Download-Browser%20Extension%20ZIP-2ea44f?style=for-the-badge" alt="Download QR Clip browser extension ZIP"></a></p>
  <p><a href="https://github.com/mohammadrezasmz2/QR-Clip/releases/download/v1.1.0/QR-Clip-v1.1.0.zip"><strong>Download ZIP / دانلود</strong></a> · <a href="https://github.com/mohammadrezasmz2/QR-Clip/releases">Releases</a> · <a href="#english">English</a> · <a href="#persian">فارسی</a></p>
  <img src="https://img.shields.io/badge/version-1.1.0-ff4d2e" alt="Version 1.1.0">
  <img src="https://img.shields.io/badge/Manifest-V3-blue" alt="Manifest V3">
  <img src="https://img.shields.io/badge/QR_generation-offline-green" alt="Offline QR generation">
  <br><br>
  <img src="docs/preview.png" width="340" alt="QR Clip offline text-to-QR code generator for Chrome and Edge">
</div>

<a id="english"></a>
## English

### Your text. Your devices. One scan.

Ever needed to send a link, a quick note, an address, or a code snippet from your desktop to your phone? QR Clip turns your text into a scannable QR code directly in your browser. Open the extension, paste or type, then scan with a compatible phone camera or QR reader. No messaging yourself, no account setup, no upload to a QR-generation website.

### Two-way transfer (new in 1.1.0)

Click **Two-way: send & receive with phone** in the popup.

| Tab | Computer → phone | Phone → computer | Internet |
| --- | --- | --- | --- |
| **No webcam** | Press **Send** | Scan the code once, type on the phone page, press **Send** | Required |
| **Files & photos** | **Send file or photo** (up to 15 MB each); arrivals are saved to Downloads | Same button on the phone page | Required (No webcam tab only) |
| **Files over QR (no internet)** | **Send file or photo as QR codes** (up to 1 MB): a repeating sequence the phone page scans | Same button on the phone page; show it to the webcam | Not needed |
| **With webcam** | **Show as QR**, scan with the phone | Make a QR on the phone page (or any QR app), show it to the webcam | Not needed (the phone page needs it on first load only) |

The QR sequence repeats until stopped (shuffled after the first pass) and the receiver shows how many parts are still missing, so a missed code just comes round again; the file is checked with a checksum before it is saved. If scanning stalls, pick a lower density or slower speed. Received files land in the Downloads folder (on iPhone tap **Save**, then find them in Files › Downloads). In the no-webcam tab, text and files are encrypted on the device (AES-GCM) with a key that travels only inside the pairing QR, then relayed through the public [ntfy.sh](https://ntfy.sh) service, whose limits apply per internet address: without an account, 250 messages a day and 20 MB of files at a time (files are sent in pieces of up to 2 MB). A VPN or iCloud Private Relay shares one address with many people and can use that allowance up; turn it off if sending fails. The webcam reads short texts and links most reliably.

The phone page lives in `docs/phone/` and is served by GitHub Pages (**Settings → Pages → Deploy from a branch → `main` / `docs`**). Forks must change `PHONE_URL` in `link.js`.

### Features

- **Live QR generation:** the preview updates automatically as you type or paste.
- **Offline QR generation:** the bundled QR library generates codes locally, without an external API. Only the no-webcam tab uses the network.
- **Multilingual text:** UTF-8 support for Persian, English and other scripts.
- **Save as PNG:** export a 240 × 240 pixel QR image with one click.
- **Copy text:** copy the original input to the desktop clipboard.
- **Minimal browser footprint:** Manifest V3; one permission, `downloads`, used only to save received files to the Downloads folder without a prompt. No host permissions.
- **Smart error correction:** automatically adapts QR error correction to the input length.
- **Clean interface:** character counter, clear button, text preview and helpful empty/error states.
- **Up to 2,000 input units:** the text field limits input to 2,000 UTF-16 code units; actual QR capacity depends on encoding and error correction.

### Installation (developer mode)

1. [Download the ZIP archive](https://github.com/mohammadrezasmz2/QR-Clip/releases/download/v1.1.0/QR-Clip-v1.1.0.zip) (or use **Code → Download ZIP**) and extract it, or clone the repository.
2. In Chrome, open `chrome://extensions/`. For Microsoft Edge, use `edge://extensions/`.
3. Enable **Developer mode** and select **Load unpacked**.
4. Select the extracted folder containing `manifest.json`.
5. Open QR Clip from the browser toolbar (pin it for easy access).

The project targets Manifest V3 Chromium browsers. This is a manual installation; no Chrome Web Store listing is claimed. Edge installation has not been independently tested.

### How to use

1. Type or paste a note, link, address, or short code snippet.
2. Scan the generated QR with your phone's camera or a compatible QR reader.
3. Copy or open the decoded content using the phone's available actions.

Use **Save QR image** to export the image, **Copy text** to copy the original text on your computer, or **Clear** to start over. Long or multibyte inputs may need to be shortened; mobile scanning behavior depends on your device.

### Privacy

[Read the full privacy policy](PRIVACY.md).

QR generation happens on your device. The popup and the webcam tab make no network requests. The no-webcam tab sends end-to-end encrypted text through ntfy.sh. There are no analytics, account system, or persistent text storage. QR codes are **not encrypted**: anyone who can see or obtain the image may decode it. Avoid sharing sensitive text in visible QR codes. External README badges are separate from the extension runtime.

### Technology

HTML, CSS, vanilla JavaScript, Canvas API, Clipboard API, Chrome Manifest V3, and a bundled QR Code Generator library by Kazuhiko Arase.

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension metadata and popup configuration |
| `popup.html` | User interface |
| `popup.css` | Visual styles and animation |
| `popup.js` | QR generation, PNG export and clipboard interaction |
| `link.html`, `link.js`, `link.css` | Two-way transfer page on the computer |
| `lib/relay.js`, `lib/ui.js` | Encrypted relay channel and shared helpers (copied into `docs/phone/`) |
| `docs/phone/` | Phone web page |
| `lib/qrcode.min.js` | Bundled QR generator (MIT notice retained) |
| `lib/jsQR.js` | Bundled QR reader for the webcam (Apache-2.0, see `lib/jsQR.LICENSE`) |
| `icons/` | Extension icons |
| `docs/preview.png` | Optimized screenshot of the rendered popup |

### Support the project

If QR Clip saves you time, give the repository a **star**, share it with a friend, or open an issue to report a bug or suggest a feature. See [promotion copy](PROMOTION.md) for ready-to-share descriptions.

### License

The bundled QR Code Generator identifies its license as MIT; its original copyright notice is preserved in the library. No license was provided for the rest of QR Clip. Project-wide reuse and redistribution terms have not been specified by the author.

---

<a id="persian"></a>
<div dir="rtl" align="right">

<h2>فارسی | معرفی افزونه QR Clip</h2>
<p><strong>بنویس، اسکن کن، کپی کن!</strong></p>
<p>QR Clip یک افزونه سبک برای انتقال متن از کامپیوتر به موبایل است. کافی است متن، لینک، آدرس یا قطعه‌کد کوتاه خود را وارد کنید تا به‌صورت خودکار یک QR Code قابل اسکن ساخته شود. بدون ارسال پیام به خودتان، بدون ساخت حساب و بدون نیاز به اینترنت برای تولید QR.</p>

<h3>انتقال دوطرفه (جدید در 1.1.0)</h3>
<p>در پنجره افزونه روی <strong>Two-way</strong> بزنید.</p>
<ul>
<li><strong>کامپیوتر بدون وبکم (نیازمند اینترنت):</strong> کد را یک بار با دوربین گوشی اسکن کنید؛ صفحه‌ای باز می‌شود و از هر دو طرف می‌توانید متن بفرستید و دریافت کنید. متن رمزنگاری سرتاسری می‌شود و از سرویس عمومی ntfy.sh رد می‌شود.</li>
<li><strong>فایل و عکس:</strong> با دکمه Send file or photo (تا ۱۵ مگابایت برای هر فایل، فقط در حالت بدون وبکم). فایل‌های دریافتی در پوشه Downloads ذخیره می‌شوند؛ در آیفون روی Save بزنید.</li>
<li><strong>فایل با QR (بدون اینترنت):</strong> فایل یا عکس تا ۱ مگابایت به چند QR پشت‌سرهم تقسیم می‌شود و تا وقتی Stop نزنید تکرار می‌شود؛ گیرنده تعداد بخش‌های جامانده را نشان می‌دهد و بعد از کامل‌شدن و بررسی صحت، فایل را در Downloads ذخیره می‌کند. اگر اسکن گیر کرد، Density را کمتر یا Speed را کندتر کنید.</li>
<li><strong>کامپیوتر با وبکم (آفلاین):</strong> برای ارسال، کامپیوتر QR نشان می‌دهد؛ برای دریافت، QR ساخته‌شده روی گوشی را جلوی وبکم بگیرید. صفحه گوشی فقط بار اول به اینترنت نیاز دارد.</li>
</ul>

<h3>قابلیت‌ها</h3>
<ul>
<li><strong>ساخت آنی QR Code:</strong> پیش‌نمایش هم‌زمان با تایپ یا جای‌گذاری متن به‌روز می‌شود.</li>
<li><strong>عملکرد آفلاین:</strong> تولید QR با کتابخانه داخلی روی دستگاه انجام می‌شود؛ فقط حالت بدون وبکم از شبکه استفاده می‌کند.</li>
<li><strong>پشتیبانی از فارسی و انگلیسی:</strong> متن‌های چندزبانه با UTF-8.</li>
<li><strong>ذخیره تصویر:</strong> خروجی PNG با ابعاد ۲۴۰ × ۲۴۰ پیکسل.</li>
<li><strong>کپی متن:</strong> انتقال متن اصلی به کلیپ‌بورد کامپیوتر.</li>
<li><strong>دسترسی‌های حداقلی:</strong> Manifest V3 فقط با مجوز downloads برای ذخیره فایل‌های دریافتی در Downloads؛ بدون دسترسی به وب‌سایت‌ها.</li>
<li><strong>تصحیح خطای خودکار:</strong> تنظیم سطح تصحیح خطا متناسب با طول متن.</li>
<li><strong>رابط کاربری ساده:</strong> شمارنده متن، دکمه پاک‌کردن و نمایش پیش‌نمایش.</li>
<li><strong>ورودی تا ۲۰۰۰ واحد UTF-16:</strong> ظرفیت واقعی QR به نوع متن و سطح تصحیح خطا بستگی دارد؛ برای متن‌های بلند فارسی ممکن است کاهش طول لازم باشد.</li>
</ul>

<h3>آموزش نصب</h3>
<ol>
<li><a href="https://github.com/mohammadrezasmz2/QR-Clip/releases/download/v1.1.0/QR-Clip-v1.1.0.zip">فایل ZIP نسخه 1.1.0</a> را دانلود و استخراج کنید.</li>
<li>در Chrome به نشانی <code>chrome://extensions/</code> یا در Edge به <code>edge://extensions/</code> بروید.</li>
<li>Developer mode را فعال کنید.</li>
<li>Load unpacked را بزنید و پوشه‌ای را انتخاب کنید که فایل <code>manifest.json</code> در آن است.</li>
<li>افزونه را از نوار ابزار مرورگر باز کنید.</li>
</ol>
<p>این پروژه برای مرورگرهای مبتنی بر Chromium با Manifest V3 طراحی شده است. نصب از طریق فروشگاه رسمی ادعا نمی‌شود و نصب مستقل در Edge آزمایش نشده است.</p>

<h3>روش استفاده</h3>
<p>متن خود را وارد کنید، QR را با دوربین یا برنامه QRخوان گوشی اسکن کنید و از گزینه کپی یا بازکردن محتوای گوشی استفاده کنید. با Save QR image تصویر را ذخیره کنید و با Copy text متن اصلی را در کامپیوتر کپی کنید.</p>

<h3>حریم خصوصی</h3>
<p><a href="PRIVACY.md">سیاست کامل حریم خصوصی</a></p>
<p>پنجره اصلی و حالت وبکم هیچ درخواست شبکه‌ای ندارند. حالت بدون وبکم متن رمزنگاری‌شده را از ntfy.sh رد می‌کند. سیستم حساب کاربری، ابزار آمارگیری یا ذخیره دائمی متن وجود ندارد. QR Code رمزنگاری‌شده نیست؛ هر فردی که تصویر آن را ببیند ممکن است بتواند محتوا را بخواند. برای اطلاعات حساس احتیاط کنید.</p>

<h3>فناوری‌ها</h3>
<p>HTML، CSS، JavaScript، Canvas API، Clipboard API، Manifest V3 و کتابخانه QR Code Generator.</p>

<h3>حمایت از پروژه</h3>
<p>اگر QR Clip برایتان مفید است، با ستاره‌دادن به مخزن در GitHub، معرفی آن به دوستان و ثبت پیشنهاد یا گزارش خطا به پیشرفت پروژه کمک کنید.</p>

<h3>مجوز</h3>
<p>اعلامیه مجوز MIT کتابخانه تولید QR حفظ شده است. برای سایر بخش‌های پروژه، مجوز مستقلی از سوی صاحب اثر ارائه نشده است.</p>
</div>

## Related projects

- [pomodoro-hover-timer](https://github.com/mohammadrezasmz2/pomodoro-hover-timer) — Local Windows focus timer, notes and habit tracker.
- [MultiVideoPro](https://github.com/mohammadrezasmz2/MultiVideoPro) — Android multi-video player.

[Browse all projects](https://github.com/mohammadrezasmz2?tab=repositories)
