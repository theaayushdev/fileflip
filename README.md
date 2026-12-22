<div align="center">
  <img src="src/ui/icon.png" width="72" alt="" />

# fileflip

**Turn a two-page scan into one upload-ready image, right from your file manager.**

Select files · Press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd> · Choose **PDF**, **DOCX** or **IMG**

[Install](#install) · [Website source](website/) · [Try the sample](#try-the-sample) · [Shortcuts](#shortcuts) · [Command line](#command-line) · [Privacy](PRIVACY.md)

  <img src="docs/media/demo.gif" width="760" alt="Fileflip converts a two-page PDF into a JPG under 300 KB, then combines two photos into a PDF." />

[Watch the MP4](docs/media/demo.mp4) · Linux (GNOME Files) · Windows (experimental)

</div>

## Try the sample

Imagine a form asks for **both sides of an ID in one image under 300 KB**. Your scanner gave you a PDF with a page for each side.

1. After [installation](#install), select the [sample PDF](docs/samples/id-card.pdf) in your file manager.
2. Press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd>, select **300K**, then choose **IMG** → **.jpg**.
3. Drag the saved preview into the upload form, or click **Folder** to find `id-card.jpg` beside the PDF.

<p align="center">
  <img src="docs/media/result-side-by-side.jpg" width="640" alt="Two sides of a fictional ID placed side by side in the exported JPG" /><br/>
  <sub>Actual output from the sample PDF · <a href="docs/media/result-side-by-side.jpg">Open the JPG</a></sub>
</p>

Fileflip converts files on your computer. You can use it offline after installation. [Phone sharing](#send-to-a-phone) is optional.

## Install

### From source

You'll need Git and [Node.js 22.12 or newer](https://nodejs.org/). Use the checkout you want to run. If you're testing a pull request, switch to its branch before running `npm ci`.

```sh
git clone https://github.com/theaayushdev/fileflip.git
cd fileflip
npm ci
npm link
fileflip setup
```

Run setup as your regular desktop user. Keep the checkout in place because `npm link` points to it. To try a conversion without changing your desktop settings, stop after `npm ci` and run this from the project folder.

```sh
node bin/fileflip.js convert img --max 300 docs/samples/id-card.pdf
```

| Platform | What setup does | How to open Fileflip |
| --- | --- | --- |
| **Linux · GNOME Files** | Installs a Nautilus script, shortcut and app entry. It may restart Files, so finish any active file operations first. | Select files in a Files window, then use the shortcut or right-click → **Scripts** → **Convert with fileflip**. |
| **Windows · Explorer** | Adds a right-click action and starts the tray app at sign-in. Desktop integration is still experimental. | Use the shortcut in Explorer or right-click → **Show more options** → **Convert with fileflip**. |

**Linux sandbox:** The popup requires a working Chromium sandbox. On systems that block the npm-installed helper, see the [Debian package build instructions](docs/release.md#linux-x86-64). Command-line conversion works independently of the popup.

**Office support:** Install [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/) for Office documents and editable PDF-to-Word conversion. Image conversions and PDF merging work without it.

## Choose an output

| I want to… | Select | Choose | Result |
| --- | --- | --- | --- |
| Meet an upload limit | A scan or photos | **IMG** + a size limit | One image within the limit, or an error if it cannot fit |
| Export a PNG | One or more supported files | **Off** → **IMG** → **.png** | One PNG at full resolution |
| Merge documents | Several PDFs, photos or Office files | **PDF** | One PDF in the order shown |
| Shrink a PDF | One PDF | **PDF** | A separate copy only if it gets smaller |
| Put photos in Word | One or more images | **DOCX** | One image per page |
| Edit PDF text in Word | One PDF | **DOCX** | LibreOffice attempts editable conversion. Without it, each page becomes an image. |

**Image format.** Click **IMG** and choose `.jpg`, `.jpeg`, `.png` or `.webp` beside it. Both JPEG extensions produce JPEG data. Use ↑ and ↓ to select, Enter to save or Esc to go back. With the limit **Off** (the default), images keep every pixel. With a limit, JPG and WebP keep as much detail as fits, and the result shows its final dimensions. PNG can't shrink without losing pixels, so Fileflip asks you to pick another format instead.

**Quality.** A file already in the chosen format is copied unchanged, including its metadata. PNG keeps transparency, PDFs keep original JPEG data where possible, and documents render at 300 DPI (as low as 150 DPI for long ones). Combining many large photos into one image may scale them to fit.

**Image layout.** Two pages sit side by side. Three or more fill a two-column grid in reading order. Click **Max size** or press **Ctrl+K** to type a custom limit in KB. Fileflip remembers your choice and uses 1,000 bytes per KB for upload limits.

**Moving the popup.** Drag the card or any of the three bands.

**File order and naming.** Drag a row to move it, use **Reverse** to flip the list, or click **×** on a row to remove it. Every batch produces one file beside the first input. Multiple inputs add `-combined` to its name. If a file already exists, Fileflip adds a number such as `scan (1).jpg`.

**PDF compression.** Fileflip removes duplicate data and compresses streams while preserving searchable text. Already-compressed scans may shrink very little. Image size limits apply only to **IMG**. Keep signed originals because rewriting a PDF can invalidate signatures.

<details>
<summary><strong>Supported inputs and limits</strong></summary>

- **Documents** — PDF, DOC, DOCX, ODT, RTF and TXT.
- **Slides and spreadsheets** — PPT, PPTX, ODP, XLS, XLSX and ODS.
- **Images** — JPG, PNG, WebP, GIF, TIFF, AVIF, HEIC, HEIF (including iPhone photos) and BMP.
- **Limits** — Up to 100 regular files totaling 128 MiB per job. Further limits apply to archives, page counts and rendered pixels. Jobs time out after three minutes. Symbolic links are skipped.
- **Scans** — Fileflip does not perform OCR. A photo of text stays an image.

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

If a pasted screenshot comes first, the result goes to **Downloads**. Use **−** to minimize the popup and keep your selection.

| Choose an image extension | Use the result |
| :---: | :---: |
| <img src="docs/media/light-hover.png" width="400" alt="Image menu beside IMG with .jpg, .jpeg, .png and .webp options" /> | <img src="docs/media/dark-saved.png" width="400" alt="Converted JPG on the dark result card with Phone and Folder actions" /> |

## Send to a phone

Click **Phone** on the front of the card to share the originals, or on the result card to share the conversion. Keep both devices on the same trusted private network.

Scan the QR code and the download starts. The link is random, only answers devices on your local network, and stops after ten minutes, or two minutes after everything has arrived. If a download drops, scan or tap the link again. Dismiss the QR, go back, minimize or close the popup to stop sharing.

> [!IMPORTANT]
> The transfer is plain HTTP, so it is not encrypted on the Wi-Fi. Use it on your own home or hotspot network, not on public Wi-Fi.

Read [how Fileflip handles files, clipboard data and temporary storage](PRIVACY.md).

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

Omit `--max` for PNG output. The CLI uses the order of the arguments. Run `fileflip --help` for all commands, or `fileflip front.jpg back.jpg` to open the popup with a selection.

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

[Development guide](docs/development.md) · [How it works](docs/how-it-works.md) · [Builds and signature verification](docs/release.md) · [Report a security issue](SECURITY.md)

Licensed under [AGPL-3.0-or-later](LICENSE).
