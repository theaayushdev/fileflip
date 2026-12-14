<div align="center">

<img src="src/ui/icon.png" width="88" alt="fileflip icon" />

# fileflip

**Select files, press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>, click PDF, DOCX or IMG. Done in about a second.**

Linux · Windows · installed with npm

<img src="docs/media/demo.gif" width="760" alt="fileflip demo: a two-page PDF becomes one image under 300 KB, then two photos become one PDF" />

<sub>▶ Full-quality video: <a href="docs/media/demo.mp4">docs/media/demo.mp4</a></sub>

</div>

---

## Why

Online forms often ask for things like *"Upload both sides of your citizenship certificate as **one** image, **under 300 KB**."* Usually all you have is a 2-page PDF from a scanner. The normal route is to open the PDF, export it, open an editor, paste both pages, save as PNG, then find a website to compress it. That takes many steps and several apps.

With fileflip, you select the PDF, press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> and click **IMG**. You get `citizenship.jpg` next to the original: both pages side by side, under 300 KB.

<p align="center"><img src="docs/media/result-side-by-side.jpg" width="640" alt="Output: front and back of a sample ID card placed side by side in one JPG" /><br/><sub>Real output from <code>docs/samples/id-card.pdf</code>: 2 pages → 1 image, 77 KB</sub></p>

---

## Contents

- [Install](#install)
- [Use it](#use-it)
- [What converts to what](#what-converts-to-what)
- [The popup](#the-popup)
- [Command line](#command-line)
- [How it works](#how-it-works)
- [Troubleshooting](#troubleshooting)
- [Uninstall](#uninstall)
- [Development](#development)
- [Licence](#licence)

---

## Install

You need **Node.js 18 or newer** ([nodejs.org](https://nodejs.org)).

```sh
npm install -g fileflip
fileflip setup
```

`npm install` downloads fileflip and its own copy of Electron (about 100 MB, once).
`fileflip setup` adds the keyboard shortcut and the right-click entry for your system. See [Use it](#use-it).

> **Private repo note:** until fileflip is published to npm, install it from a clone:
> ```sh
> git clone https://github.com/theaayushdev/fileflip.git
> cd fileflip && npm install && npm link
> fileflip setup
> ```

**Optional: LibreOffice.** Needed only for **Word → PDF/IMG** and **PDF → editable DOCX**. Everything else works without it. Get it from [libreoffice.org](https://www.libreoffice.org), or on Ubuntu: `sudo apt install libreoffice`.

---

## Use it

### Linux (GNOME Files / Nautilus)

| How | Steps |
|---|---|
| **Shortcut** | In Files, select one or more files → <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> |
| **Right-click** | Right-click the files → **Scripts** → **Convert with fileflip** |
| **Drag and drop** | Open **fileflip** from the app menu and drag files into the box |

> `fileflip setup` restarts Files (`nautilus -q`) for you: Files runs in the background and only reads new shortcuts when it starts. The shortcut works in Files windows; on Desktop icons use right-click → Scripts.
>
> The shortcut works inside the Files window. For files on the desktop, open fileflip from the app menu and drag them in.

### Windows (Explorer)

| How | Steps |
|---|---|
| **Shortcut** | In Explorer, select files → <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> |
| **Right-click** | Right-click → **Convert with fileflip**. On Windows 11 it's under **Show more options** |
| **Tray** | Click the fileflip icon in the tray and drag files in |

`setup` starts fileflip in the tray and adds it to sign-in, so the shortcut is always ready.

> ⚠️ The Windows integration is written but **not yet tested on a real Windows PC**. Please report anything that doesn't work.

---

## What converts to what

| From ↓ &nbsp; To → | **PDF** | **DOCX** | **IMG** |
|---|---|---|---|
| **PDF** | merges several PDFs into one | editable Word file ¹ | all pages in one image |
| **Word / ODT / RTF / TXT** | ✓ ¹ | — | ✓ ¹ |
| **PowerPoint / Excel / ODP / ODS** | ✓ ¹ | — | ✓ ¹ |
| **PNG / JPG / WebP / HEIC / TIFF / GIF / BMP** | one page per image | one page per image | combined into one image |

¹ uses LibreOffice

**Several files at once:** they always become **one** output, in the order shown in the popup. Use **Swap order** to reverse it, or **×** to drop a file.

**How pages are laid out in one image:**

| Pages | Layout |
|---|---|
| 1 | as is |
| 2 | side by side (front \| back) |
| 3 or more | 2-column grid: 1 \| 2, 3 \| 4, … |

Pages are scaled to the same height so they line up, with a white margin.

**Max size** (Off / 100K / 200K / 300K / 500K). With a limit set, the image is saved as **JPG**, because PNG barely shrinks. fileflip lowers JPEG quality first (90 → 50). If that's not enough, it shrinks the image dimensions 20% at a time until the file fits. **Off** saves a full-quality PNG. Your choice is remembered.

**Where files go:** next to the first input. The name is the input's name, plus `-combined` when several files were merged. Nothing is ever overwritten: if the name exists you get `name (1).jpg`.

---

## The popup

| Light | Dark |
|---|---|
| <img src="docs/media/light-single.png" alt="One PDF selected, light mode" /> | <img src="docs/media/dark-single.png" alt="One PDF selected, dark mode" /> |
| <img src="docs/media/light-multi.png" alt="Two files selected, light mode" /> | <img src="docs/media/dark-multi.png" alt="Two files selected, dark mode" /> |
| <img src="docs/media/light-hover.png" alt="Pointing at IMG" /> | <img src="docs/media/dark-saved.png" alt="After saving, with Show in folder" /> |
| <img src="docs/media/light-empty.png" alt="Empty drop window" /> | <img src="docs/media/dark-empty.png" alt="Empty drop window, dark" /> |

The layout follows the original sketch: the **file card**, with three rounded bands on its right edge, **PDF**, **DOCX** and **IMG** from top to bottom. They slide out from behind the card when the popup opens, right where your mouse pointer is; the one you point at moves out a little.

**Keys:** <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> (or <kbd>P</kbd> <kbd>D</kbd> <kbd>I</kbd>) pick PDF / DOCX / IMG · <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>Enter</kbd> work too · <kbd>Esc</kbd> closes. Clicking outside the shapes also closes.

**After saving, the card flips over** and its back shows the result: a preview of the image or the PDF's first page, its name and size. From there:

- **Drag the preview** straight into a chat, an email or an upload form.
- **Phone** shows a QR code. Scan it with a phone on the same Wi-Fi and the file downloads there. The link is random, serves only that one file, and stops when you close the popup (or after 10 minutes).
- **Folder** opens the folder with the file selected. The arrow in the corner (or <kbd>←</kbd>) turns the card over again to convert to something else.

**Just want it on your phone?** The front of the card has **Phone** too: it sends the original file(s) without converting. With several files the phone gets a small page with one link per file.

**Options that don't apply are greyed out.** For example, PDF → PDF on a single PDF shows "Already a PDF".

**Look:** black and white only, following the system light/dark setting: solid shapes with hairline edges. The band you point at inverts.

---

## Command line

Same engine, no window. Useful in scripts or over SSH.

```sh
fileflip convert img --max 300 citizenship.pdf     # → citizenship.jpg, under 300 KB
fileflip convert img scan.pdf                      # → scan.png, full quality
fileflip convert pdf front.jpg back.jpg            # → front-combined.pdf
fileflip convert docx letter.pdf                   # → letter.docx (editable, needs LibreOffice)
fileflip convert pdf report.docx                   # → report.pdf (needs LibreOffice)

fileflip                     # open the empty drop window
fileflip a.pdf b.png         # open the popup with these files
fileflip setup | remove      # add / remove shortcut and menu entries
fileflip --help
```

---

## How it works

```mermaid
flowchart LR
    A["Files / Explorer<br/>Ctrl+Alt+C or right-click"] --> B["fileflip command<br/>(bin/fileflip.js, Node)"]
    B -->|"starts, or hands files to<br/>the running instance"| C["Popup<br/>(Electron)"]
    C -->|"click PDF / DOCX / IMG"| D["Worker<br/>(src/worker.js, Node)"]
    D --> E["converter.js"]
    E --> F["MuPDF<br/>render PDF pages"]
    E --> G["sharp<br/>combine, resize, compress"]
    E --> H["pdf-lib / docx<br/>build PDF & Word files"]
    E --> I["LibreOffice<br/>Word ↔ PDF (optional)"]
    E -->|"saved next to original"| J["citizenship.jpg"]
```

More detail on each part, the design choices and platform quirks: **[docs/how-it-works.md](docs/how-it-works.md)**.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> does nothing in Files | Run `nautilus -q` once (it keeps running in the background), then reopen Files. |
| Still nothing | Check `~/.cache/fileflip.log`. If it has a `launch:` line, the shortcut works and the popup failed: the error follows that line. No line means Files didn't run the script; re-run `fileflip setup`. |
| "LibreOffice is needed for this conversion" | Install LibreOffice (see [Install](#install)). Only Word/Office files and PDF → editable DOCX need it. |
| PDF → DOCX looks messy | Expected for complex layouts: PDFs store positioned text, not paragraphs. Simple text converts well. |
| "Could not get the image under N KB" | The content is too detailed for that limit even at small sizes. Choose a larger limit. |
| Image too blurry after **Max size** | Use the next limit up. Many pages in one image means each page gets fewer pixels. |
| Popup appears but has no files (Windows shortcut) | The shortcut reads the selection of the Explorer window in front. Click inside the Explorer window first, then press it. |
| Electron sandbox error on Linux | The launcher adds `--no-sandbox` automatically when Ubuntu blocks the sandbox helper. If you start Electron by hand, add it yourself. |

---

## Uninstall

```sh
fileflip remove          # removes shortcut, menu entries, startup item
npm uninstall -g fileflip
```

---

## Development

```sh
git clone https://github.com/theaayushdev/fileflip.git
cd fileflip
npm install
npm start -- docs/samples/id-card.pdf     # run the popup from source
```

Project layout, test commands and how the screenshots and video are made: **[docs/development.md](docs/development.md)**.

---

## Licence

[AGPL-3.0-or-later](LICENSE). fileflip uses [MuPDF](https://mupdf.com), which is AGPL. You may use, change and share fileflip freely. If you distribute a modified version, or run one as a service, you must publish its source under the same licence.
