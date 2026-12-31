# <img src="src/ui/icon.png" width="36" alt="" /> Fileflip

Fileflip is a free desktop app for converting files offline. You can turn photos into a PDF, combine several documents into one attachment, or make a picture small enough to upload, right from the folder where you keep your files.

## Why use Fileflip?

You’re filling out an application and the form says **“Upload one JPG, maximum 300 KB.”** You have a PDF with the front of your ID on one page and the back on another.

You could search for a PDF converter, download both pictures, find a tool to put them side by side, then shrink the result until the form accepts it. Along the way, you may have to upload a copy of your ID to websites you’ve never used before.

**With Fileflip, you can do all three in one window.** Select the PDF, press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd>, choose **300K**, then **IMG → .jpg**. Fileflip saves a single picture beside your PDF. You can check that both sides are readable and drag it straight into the form.

**The conversion happens entirely on your computer.** After setup, you can use Fileflip even with Wi-Fi turned off. You don’t need an account, and Fileflip never sends your documents to a conversion website. You decide where to share the finished file.

[Install Fileflip](#install) · [Try the sample](#try-the-sample) · [See more everyday uses](#everyday-uses) · [Privacy](PRIVACY.md)

<p align="center">
  <img src="docs/media/demo.gif" width="760" alt="Fileflip converts a two-page PDF into a JPG under 300 KB, then combines two photos into a PDF." /><br/>
  <a href="docs/media/demo.mp4">Watch the MP4</a>
</p>

## Everyday uses

### Send several files as one attachment

Suppose you need to submit an expense report. You have two photos of paper receipts and a PDF invoice from your email. Select all three in your folder, press **Ctrl+Alt+C** and drag the invoice to the top of the list. Choose **PDF** to get one document with the invoice first and each receipt on its own page.

You can drag the finished PDF straight into your email. The original photos and invoice stay where they were, so you can use them again later.

### Make a photo fit an online form

If a site won’t accept an iPhone photo, check whether it asks for a particular file type, a smaller file, or both.

- **“JPG only”** means the site needs a different kind of file. Select your HEIC photo, choose **Off** for the size limit and choose **IMG → .jpg**.
- **“File too large”** means there’s a size limit. If the form says 200 KB, click **Max size**, type `200`, press **Enter** and choose **IMG → .jpg**. Fileflip adjusts the picture to fit, so you don’t have to guess how much to shrink it.

Fileflip remembers the limit. If you’re preparing several photos for the same form, you can convert them one at a time with the same setting. **Selecting them together makes one combined image.**

### Work with a document you already have

| What you need | What to choose | What you get |
| --- | --- | --- |
| A smaller PDF to email | Select one PDF and choose **PDF** | A smaller copy if Fileflip can reduce it. Searchable text stays searchable. |
| Photos in a Word document | Select the photos and choose **DOCX** | A Word file with one photo per page, ready for you to add notes. |
| A PDF version of a Word file | Select the document and choose **PDF** | A PDF you can send to someone who doesn’t have Word. Requires [LibreOffice](#office-support-optional). |
| A screenshot you can attach | Paste it into an empty Fileflip window with **Ctrl+V** and choose **Off → IMG → .png** | A picture in your **Downloads** folder. |

## How to use Fileflip

After [setup](#install), open **Files** on Linux (GNOME) or **File Explorer** on Windows (experimental). The same shortcut works for all of the examples above.

1. **Select your files and press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd>.** A small window opens with your selection. You can also right-click and choose **Convert with fileflip** from the [file manager menu](#3-enable-the-shortcut-and-right-click-menu).
2. **Check the order.** Drag a file up or down, click **+** to add another, or click **×** to leave one out. Removing a file from this list leaves it on your computer.
3. **Choose what you want to make.** Click **PDF** for a document, **DOCX** for Word or **IMG** for a picture. For pictures, set any size limit first, then choose JPG, PNG or WebP from the image menu.
4. **Use the saved file.** Drag the preview into a form or email, press **Ctrl+C** to copy the file, or click **Folder** to find it beside the first file in your list. Fileflip adds a number to the name if a file already exists.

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

This is a one-time setup. Once the shortcut works, you can do everyday conversions without opening a terminal.

[Shortcuts](#shortcuts) · [Conversion details](#conversion-details) · [Command line](#command-line) · [Troubleshooting](#troubleshooting)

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

### Office support (optional)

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

## Contact

[theaayushdev07@gmail.com](mailto:theaayushdev07@gmail.com)
