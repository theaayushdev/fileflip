<div align="center">
  <img src="src/ui/icon.png" width="72" alt="" />

# Fileflip

**Convert, combine and shrink files offline, right from your file manager.**

[Install](#install) · [Try the sample](#try-the-sample) · [Shortcuts](#shortcuts) · [Command line](#command-line) · [Privacy](PRIVACY.md)

</div>

A form asks for one JPG under 300 KB, but your scanner gave you a two-page PDF. With Fileflip, you can put both pages side by side in one image and set the size limit in the same window.

**Fileflip converts files on your computer.** You don’t need to find a converter website, upload a private document or download the result. Once you’ve installed Fileflip, you can use it offline without an account.

## How to use Fileflip

1. After [setup](#install), **select your files** in GNOME Files on Linux or File Explorer on Windows (experimental).
2. **Press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd>**. Drag the files into the order you want.
3. **Choose PDF, DOCX (Word) or IMG (image).** For an image, set a size limit if needed, then click **IMG** and choose a format.

Fileflip saves one new file beside the first original. Your originals stay untouched. Drag the preview straight into a form or email, or click **Folder** to find the saved file.

<p align="center">
  <img src="docs/media/demo.gif" width="760" alt="Fileflip converts a two-page PDF into a JPG under 300 KB, then combines two photos into a PDF." /><br/>
  <a href="docs/media/demo.mp4">Watch the MP4</a>
</p>

## Everyday uses

| Everyday task | What to do |
| --- | --- |
| Send a week’s receipts as one attachment | Select the photos and PDFs, put them in order and choose **PDF**. |
| Upload an iPhone photo to a site that only accepts JPG | Select the HEIC photo and choose **IMG** → **.jpg**. |
| Fit an ID scan into a 300 KB upload field | Select the scan, click **300K**, then choose **IMG** → **.jpg**. Fileflip remembers the limit for next time. |
| Make a PDF smaller for email | Select one PDF and choose **PDF**. Fileflip saves a copy only if it gets smaller. |
| Put photos into a Word document | Select the photos and choose **DOCX**. Each photo gets its own page. |
| Save a screenshot as a PNG | Paste it into Fileflip with **Ctrl+V**, then choose **Off** → **IMG** → **.png**. Find it in **Downloads**. |

## Try the sample

Use the [fictional ID scan](docs/samples/id-card.pdf) included with Fileflip to practice without using a personal document.

1. After [installation](#install), open the `docs/samples` folder and select `id-card.pdf`.
2. Press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd>, click **300K**, then choose **IMG** → **.jpg**.
3. Click **Folder** to find `id-card.jpg` beside the PDF. Check that both sides are readable before you submit a real scan.

<p align="center">
  <img src="docs/media/result-side-by-side.jpg" width="640" alt="Two sides of a fictional ID placed side by side in the exported JPG" /><br/>
  <sub>Actual output from the sample PDF · <a href="docs/media/result-side-by-side.jpg">Open the JPG</a></sub>
</p>

## Send to a phone

Phone sharing is optional. Connect both devices to the same trusted Wi-Fi network. Click **Phone** before converting to send the originals or after converting to send the result. Scan the QR code with your phone to download the files.

The link works only on your local network. It expires after ten minutes or two minutes after all files have downloaded, whichever comes first. You can scan again if a download fails. To stop sharing immediately, dismiss the QR code, go back, minimize or close the window.

> [!IMPORTANT]
> Phone transfers are unencrypted. Keep the QR code private and use your home network or personal hotspot. Avoid public Wi-Fi.

If you save files in a cloud-synced folder, your sync app may upload them separately. [Read more about privacy](PRIVACY.md).

## Install

### 1. Get Fileflip

Install [Node.js 22.12 or newer](https://nodejs.org/en/download) with npm. You'll need internet access to download Fileflip and its dependencies. Once installed, you can convert files offline.

[Download the source ZIP](https://github.com/theaayushdev/fileflip/archive/refs/heads/main.zip), extract it to a folder you plan to keep, then open a terminal or PowerShell in the folder containing `package.json`.

If you use Git, you can get the same files by running these commands instead.

```sh
git clone https://github.com/theaayushdev/fileflip.git
cd fileflip
```

### 2. Install dependencies and try a conversion

```sh
npm ci
node bin/fileflip.js convert img --max 300 docs/samples/id-card.pdf
```

The second command tests the [sample conversion](#try-the-sample) without changing your desktop settings. Look for `id-card.jpg` in `docs/samples`. Repeating the conversion creates a numbered copy.

### 3. Enable the shortcut and right-click menu

Run these commands as your regular desktop user. On Linux, finish any file transfers first because setup may close GNOME Files.

```sh
npm link
fileflip setup
```

Keep the project folder in place. Both the `fileflip` command and the desktop shortcuts use it.

| Platform | What setup adds | How to open Fileflip |
| --- | --- | --- |
| **Linux · GNOME Files** | A shortcut, a Nautilus script and an app launcher | Reopen Files, select files and press **Ctrl+Alt+C** or right-click → **Scripts** → **Convert with fileflip**. |
| **Windows · File Explorer** (experimental) | A right-click action and a tray app that starts at sign-in | Select files in Explorer and press **Ctrl+Alt+C** or right-click → **Convert with fileflip**. On Windows 11, check **Show more options**. |

You can also run `fileflip` to open an empty window and drop files into it.

**Linux sandbox.** The popup needs a working Chromium sandbox. If your system blocks the npm-installed helper, see the [Debian package build instructions](docs/release.md#linux-x86-64). Command-line conversion works independently of the popup.

### 4. Add Office support (optional)

Install [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/) to convert Office documents, presentations and spreadsheets. You can convert photos, merge PDFs and run the sample without it.

For a single PDF, **DOCX** uses LibreOffice to try to produce editable text. Without LibreOffice, each PDF page becomes an image in Word. Fileflip doesn't recognize text in scanned images (OCR).

## Conversion details

- **File order and names.** Drag rows to reorder, click **Reverse** to flip the list or **×** to remove a file. Multiple inputs add `-combined` to the first file's name. If the name is taken, Fileflip adds a number, such as `scan (1).jpg`. When a pasted screenshot comes first, the result goes to **Downloads**.
- **Image layout.** Two pages appear side by side. Three or more form a two-column grid in reading order. Large batches may be scaled down to fit.
- **Image size.** Click **Max size** or press **Ctrl+K** to enter a custom limit in KB (1,000 bytes each). Choose **Off** to clear it. The limit applies only to **IMG**. JPG and WebP can reduce quality or dimensions to fit. If a full-resolution PNG won't fit, try JPG or WebP.
- **Image quality.** Both `.jpg` and `.jpeg` produce JPEG files. A single image already in the requested format and within the limit is copied unchanged, including metadata. Documents render at 300 DPI, down to 150 DPI for longer documents.
- **PDF compression.** Fileflip removes duplicate data and compresses streams while keeping text searchable. Already-compressed scans may shrink very little. Keep signed originals because rewriting a PDF can invalidate signatures.

<details>
<summary><strong>Supported inputs and limits</strong></summary>

- **Documents** — PDF, DOC, DOCX, ODT, RTF and TXT.
- **Slides and spreadsheets** — PPT, PPTX, ODP, XLS, XLSX and ODS.
- **Images** — JPG, PNG, WebP, GIF, TIFF, AVIF, HEIC, HEIF (including iPhone photos) and BMP.
- **Limits** — Up to 100 regular files totaling 128 MiB per job. Further limits apply to archives, page counts and rendered pixels. Jobs time out after three minutes. Symbolic links are skipped.

</details>

## Shortcuts

| Key | Action |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> | Open the selected files after setup |
| <kbd>Ctrl</kbd> + <kbd>O</kbd> | Browse for files to add, same as the **+** button |
| <kbd>Ctrl</kbd> + <kbd>V</kbd> | Paste copied files or a screenshot into the popup |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Enter an image limit, then press Enter to save or Esc to discard |
| <kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd> | Convert to PDF or DOCX, or open the image format menu. P / D / I also work. |
| <kbd>↑</kbd> / <kbd>↓</kbd> and <kbd>Enter</kbd> | Select an available conversion and run it |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> | Copy the result as a file. On Linux, keep the popup open until you paste. |
| <kbd>←</kbd> or <kbd>Backspace</kbd> | Return to the original selection |
| <kbd>Esc</kbd> | Cancel a running job or close an idle popup |

Drag the card or any of the three bands to move the popup. Use **−** to minimize the popup and keep your selection.

| Choose an image extension | Use the result |
| :---: | :---: |
| <img src="docs/media/light-hover.png" width="400" alt="Image menu beside IMG with .jpg, .jpeg, .png and .webp options" /> | <img src="docs/media/dark-saved.png" width="400" alt="Converted JPG on the dark result card with Phone and Folder actions" /> |

## Command line

Use `fileflip convert` in scripts or without a desktop. Paths containing spaces need quotes.

```sh
fileflip convert img --max 250 "ID scan.pdf"
fileflip convert img scan.pdf
fileflip convert pdf front.jpg back.jpg
fileflip convert pdf report.pdf
fileflip convert docx letter.pdf
fileflip convert pdf "Application form.docx"
```

For `img`, use `--max` for a size-limited JPG or omit it for a PNG. The CLI uses the order of the arguments. Run `fileflip --help` for all commands, or `fileflip front.jpg back.jpg` to open the popup with a selection.

## Troubleshooting

<details>
<summary><strong>The shortcut does nothing</strong></summary>

On GNOME, reopen Files after setup. If needed, finish any active file operations, run `nautilus -q`, then reopen Files. The shortcut works inside a Files window. On Windows, check that the tray app is running and Explorer has focus.

</details>

<details>
<summary><strong>The image is blurry or the conversion exceeds a limit</strong></summary>

Raise the KB limit or split the selection into smaller batches. For several pages of small print, PDF usually keeps more detail. If a job was interrupted, check the output before using it.

</details>

<details>
<summary><strong>Upgrade or remove the integration</strong></summary>

After updating a linked checkout, run `npm ci` and `fileflip setup` again. Older Linux shortcuts may have logged file paths in `~/.cache/fileflip.log`. Setup replaces the shortcut and leaves existing logs untouched.

To uninstall a linked checkout, run `fileflip remove` first, then `npm unlink -g fileflip`. On Windows, quit the tray app too. For packaged builds, use the system's package manager or uninstaller.

</details>

## Development

```sh
npm test
npm audit --omit=dev
npm start -- docs/samples/id-card.pdf
```

[Website source](website/) · [Development guide](docs/development.md) · [How it works](docs/how-it-works.md) · [Builds and signature verification](docs/release.md) · [Report a security issue](SECURITY.md)

Licensed under [AGPL-3.0-or-later](LICENSE).
