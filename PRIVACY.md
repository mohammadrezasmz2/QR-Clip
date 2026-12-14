# Privacy Policy — QR Clip

QR Clip (version 1.1.0) is a browser extension that converts user-entered text into QR codes locally.

## Data handling

- Text entered or pasted into the popup is processed locally to generate a QR code.
- The popup and the **With webcam** tab do not transmit text anywhere.
- The **No webcam** tab of the two-way page, and the phone page opened from its pairing code, send text through the public relay https://ntfy.sh. Text is encrypted on your device with AES-GCM before it is sent. The relay can see IP addresses, timing, message sizes and a random channel name, and may keep the encrypted messages for a limited time (normally up to about 12 hours). The pairing tab connects to the relay as soon as it is opened.
- The pairing key is in the QR code. Anyone who scans or photographs it can read and send messages in that session. **New code** starts a new session. The key is kept in the tab's session storage so that a reload stays paired.
- Files and photos sent in the **No webcam** tab are encrypted the same way and uploaded to ntfy.sh as attachments (up to 15 MB each), which the relay keeps for about 3 hours. The file name and type are encrypted too; the relay sees the encrypted size.
- The **With webcam** tab uses the camera only after you press **Start camera**; video frames are processed locally and not stored.
- The phone page is served by GitHub Pages, so GitHub receives ordinary web request data. The pairing key is in the URL fragment, which is not sent to GitHub.
- There are no analytics, advertising trackers or accounts.
- Selecting **Copy text** writes the entered text to your device clipboard. Selecting **Save QR image** saves a PNG to your device using the browser's download mechanism.
- The extension declares one permission, `downloads`, used only to save files received from your phone to the Downloads folder. It declares no host permissions.

QR codes are not encrypted. Anyone who can access a QR image may be able to decode its contents. Your operating system, browser, clipboard manager, or phone's QR scanner may handle data independently of QR Clip.

## Contact

For privacy questions or bug reports, use the [GitHub issue tracker](https://github.com/mohammadrezasmz2/QR-Clip/issues). Do not include private text or sensitive QR images in public issues.

This policy describes the extension, not GitHub or external websites linked from the repository.
