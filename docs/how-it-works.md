# How fileflip works

This page explains each part of fileflip, why it's built that way, and the platform quirks it works around.

- [The big picture](#the-big-picture)
- [1. Getting the files: shortcuts and menus](#1-getting-the-files-shortcuts-and-menus)
- [2. The launcher](#2-the-launcher)
- [3. The popup](#3-the-popup)
- [4. The worker](#4-the-worker)
- [5. The conversion engine](#5-the-conversion-engine)
- [6. Platform quirks](#6-platform-quirks)
- [Libraries](#libraries)

---

## The big picture

```mermaid
sequenceDiagram
    actor U as You
    participant FM as Files / Explorer
    participant L as Launcher<br/>(bin/fileflip.js)
    participant P as Popup<br/>(Electron main + UI)
    participant W as Worker<br/>(Node child process)

    U->>FM: select id-card.pdf, press Ctrl+Alt+C
    FM->>L: run script with selected paths
    L->>P: start Electron (or pass files to the running one)
    P-->>U: popup: file card + PDF / DOCX / IMG bands
    U->>P: click IMG (max 300 KB)
    P->>W: {"target":"img","files":[…],"opts":{"maxKB":300}}
    W->>W: render pages → side by side → JPEG under 300 KB
    W-->>P: {"ok":true,"name":"id-card.jpg","size":78379}
    P-->>U: "Saved id-card.jpg · 77 KB"  [Show in folder]
```

| File | Runs in | Job |
|---|---|---|
| `bin/fileflip.js` | Node | the `fileflip` command: launch, `setup`, `remove`, `convert` |
| `src/main.js` | Electron main | window, single instance, tray + global shortcut (Windows), IPC |
| `src/preload.cjs` | Electron preload | the small, safe API the page may call |
| `src/ui/*` | Electron page | the popup: card, bands, animation, keys, drag and drop |
| `src/worker.js` | Node child | runs one conversion, prints JSON |
| `src/converter.js` | Node | all conversion logic, no UI |
| `src/kinds.js` | both | file-type detection (no heavy imports) |
| `src/windows-selection.js` | Electron main | Windows: read the Explorer selection |

---

## 1. Getting the files: shortcuts and menus

The hard part of "select files, press a shortcut" is knowing *which files are selected*. Each system answers that differently.

### Linux: a Files (Nautilus) script

`fileflip setup` writes `~/.local/share/nautilus/scripts/Convert with fileflip`, a small bash script, and binds it to a key in `~/.config/nautilus/scripts-accels`:

```
<Control><Alt>c Convert with fileflip
```

When you press the shortcut, Files runs the script and passes the selection in `NAUTILUS_SCRIPT_SELECTED_FILE_PATHS`, one absolute path per line. The script splits on newlines only (`IFS=$'\n'`, `set -f`), so names with spaces or `*` survive. Then it calls `fileflip` with those paths and appends to `~/.cache/fileflip.log`.

**Why not a global hotkey?** GNOME on Wayland doesn't let apps grab system-wide shortcuts. Even if it did, a global hotkey can't ask Files what's selected. The Files script gets both the key and the selection.

**Why no "Open With → fileflip"?** A `.desktop` file that lists file types (`MimeType=`) in `~/.local/share/applications` gets priority over system apps. GNOME then quietly makes it the **default** app for any type without an explicit default, so double-clicking a DOCX would open fileflip. setup now registers only a launcher entry with no file types.

### Windows: registry menu + tray process

`fileflip setup` writes, for the current user only (no admin rights needed):

| Key | Value |
|---|---|
| `HKCU\Software\Classes\*\shell\fileflip` | "Convert with fileflip", `MultiSelectModel=Player` |
| `…\fileflip\command` | `"electron.exe" "<fileflip folder>" "%1"` |
| `HKCU\…\CurrentVersion\Run\fileflip` | `"electron.exe" "<fileflip folder>" --tray` |

Explorer starts **one process per selected file**. fileflip merges them (see [single instance](#single-instance)).

For the shortcut, a tray process registers <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>. When pressed, *before* its window takes focus, it runs a short PowerShell script (`src/windows-selection.js`). The script finds the window in front with `GetForegroundWindow`, matches it against `Shell.Application.Windows()`, and lists `Document.SelectedItems()`.

---

## 2. The launcher

`bin/fileflip.js` is what `npm install -g` puts on your PATH. To open the popup it starts Electron **detached** and returns at once:

```
electron [--no-sandbox] <fileflip folder> <files…>     env FILEFLIP_NODE=<path to node>
```

- `FILEFLIP_NODE` tells the app which real Node binary to use for the [worker](#4-the-worker).
- `--no-sandbox` is added only on Linux and only when the sandbox helper isn't set up as root. See [quirks](#6-platform-quirks).

---

## 3. The popup

### Window

Frameless and always on top. The popup is 512 × 456 and opens with the **file card under the mouse pointer**, which is where you just clicked the file, kept inside the screen.

- **Windows, macOS, Linux on X11:** the window is that size, moved to the pointer with `setPosition`.
- **Linux on Wayland (GNOME):** apps can't place their own windows or read the pointer. So fileflip maximizes a transparent window over the work area, and the page moves the popup to the pointer. A window that appears under the pointer gets a mouse event about 50 ms after it is shown; positions from before the window reached its final size are dropped, so main sends `shown` once it is maximized and the page uses the next pointer position. If none arrives within 400 ms it stays centred. `FILEFLIP_NO_OVERLAY=1` turns this off.

The window itself is fully **transparent** on every system: the page paints only the file card, the three bands and the size bar, so a system material (Windows acrylic, macOS vibrancy) would show as a rectangle around them and isn't used. A click on the empty space around the shapes closes the popup, like clicking outside it.

The look is black and white only, following the system light/dark setting: solid shapes with hairline edges and soft shadows. The band under the pointer, and the one converting, inverts.

### Single instance

`app.requestSingleInstanceLock()` keeps one fileflip running. A second launch hands its files to the first through `second-instance`:

- If it arrives **within 1.5 s** of the last one, its files are **added** to the batch. That's how Windows' one-process-per-file becomes one list.
- Otherwise it **replaces** the files: a new selection is a new job.

### Page and safety

The page runs sandboxed with `contextIsolation`. It can't touch Node or the disk. It sees only the functions in `preload.cjs`: get/set files, convert, show in folder, close, and `webUtils.getPathForFile` for drag and drop. A strict Content-Security-Policy allows only local files.

### The bands

The layout follows the original sketch: a **file card**, and on its right edge one rounded "sail" cut into three bands, **PDF**, **DOCX** and **IMG** from top to bottom. `app.js` computes their outlines: the outer edge is one cubic curve, the dividers are gentle curves that sag a little, and every corner is rounded by trimming the outline on both sides of the corner and joining it with a curve. Each band is a `div` clipped with `clip-path: path(...)`, so the pointer only hits its own shape. An SVG on top draws the bright rim and the progress line along the outer edge.

Animation is CSS only. On open the card fades up, then the bands slide out from behind it one after another, top to bottom, with a slight overshoot. Esc or closing reverses it. Pointing at a band (or ↑/↓) nudges it outward and inverts it.

### The back of the card

When a conversion succeeds the card turns over (a CSS 3D flip: two faces with `backface-visibility: hidden`).

- **Preview:** the worker adds a small JPEG `thumb` (data URL) to its answer: the image itself, or the first page of a PDF rendered with mupdf. DOCX has no preview; the back shows a page icon.
- **Drag out:** dragging the preview sends `drag-out` to main, which calls `webContents.startDrag({file, icon})`. On Wayland the overlay window would catch the drop itself, so main makes it click-through (`setIgnoreMouseEvents(true)` sets an empty input region) until `startDrag` returns, which is when the drag ends.
- **Phone:** main starts an HTTP server on the machine's LAN address (Wi-Fi / Ethernet, skipping Docker, VM and VPN interfaces) on a random port. For one file it serves exactly one URL, `/<random token>/<file name>`, as a download. For several (Phone on the front of the card, which shares the originals) `/<token>/` is a small page linking `/<token>/<n>/<file name>` for each. Everything else is 404. The page shows the URL as a QR code (`qrcode` package, black on white so every phone camera reads it). The server stops on Back, on close, or after 10 minutes. The phone must be on the same network, and a firewall must allow incoming connections.

### Smart hints

Each option's hint changes with the selection ("Merge into one PDF", "Editable Word file", "Pages side by side"). An option that would do nothing is disabled: one PDF → PDF, or one DOCX → DOCX.

---

## 4. The worker

Conversions do **not** run inside Electron. `main.js` starts `node src/worker.js '<job json>'` for each conversion and reads one line of JSON back.

**Why:** on Linux, Electron includes its own copy of GLib, and sharp's image library (libvips) uses the system GLib. Loaded into one process they clash: you get floods of `GLib-GObject-CRITICAL` errors and possible crashes. A plain Node child process avoids that completely. It also keeps the popup responsive during a 15-second LibreOffice job.

If `FILEFLIP_NODE` isn't set (for example when Windows starts Electron straight from the registry), the worker runs on Electron's built-in Node via `ELECTRON_RUN_AS_NODE=1`. That's safe on Windows, where the GLib clash doesn't happen.

---

## 5. The conversion engine

Everything is in `src/converter.js`. Files are used **in the order given**.

### Every input becomes page images

```mermaid
flowchart LR
    pdf[PDF] -->|MuPDF, 150 dpi| pages[(page images)]
    img[Image] -->|sharp: rotate by EXIF,<br/>white background, ≤ 2480 px| pages
    office[Word / Office] -->|LibreOffice → PDF| pdf
```

- **150 dpi** is sharp enough for forms and small enough to compress well.
- **2480 px** is A4 at 300 dpi. It stops 12-megapixel phone photos from making huge PDFs (6 MB → 560 KB in testing) and Word files (63 MB → 555 KB).

### → IMG

1. Gather the pages of all files.
2. **Combine:** scale every page to the shortest page's height, then place them in 2 columns (1 page as is, 2 side by side, 3+ as a grid) with a 24 px white gap.
3. **No limit:** save as PNG.
4. **With a limit:** save as JPEG. Try quality 90, 80, 70, 60, 50. If none fits, shrink the width by 20% and try again, up to 12 rounds.

### → PDF

Built with **pdf-lib**. Images become one page each, sized to the image (re-encoded JPEG, quality 85). PDFs are copied page by page. Office files go through LibreOffice first.

### → DOCX

- **One PDF or Office file + LibreOffice installed:** LibreOffice converts it, so the text stays **editable**. PDFs use `--infilter=writer_pdf_import`.
- **Otherwise:** one page per image or rendered page, fitted inside A4 margins, built with the **docx** library. It looks identical but isn't editable.

### Output name

`outputPath()` uses the first file's name (plus `-combined` for several files) in the first file's folder. It adds ` (1)`, ` (2)`, … rather than overwrite anything.

### LibreOffice details

- Found at the usual install paths on Linux (apt, snap, flatpak), Windows and macOS.
- Runs with its **own profile** (`-env:UserInstallation=…`), so it works even while you have LibreOffice open. Without it, headless conversion silently fails. The profile is kept between runs so later conversions start faster.
- The **snap** build can't see `/tmp` or hidden folders, so with snap LibreOffice the scratch files go in `~/snap/libreoffice/common/fileflip-tmp`.

---

## 6. Platform quirks

| Quirk | Where | What fileflip does |
|---|---|---|
| Apps can't register global shortcuts on Wayland | GNOME | Shortcut is a Files script accelerator |
| `chrome-sandbox` must be setuid root; npm can't do that | Ubuntu 24.04+ | Launcher adds `--no-sandbox` only when the helper isn't set up. The page loads only fileflip's own files under a strict CSP. |
| sharp and Electron clash over GLib | Linux | Conversions run in a separate Node process |
| Snap apps can't read `/tmp` | Ubuntu snap LibreOffice | Scratch folder inside `~/snap/libreoffice/common` |
| Files keeps running after its windows close | GNOME | setup runs `nautilus -q` for you; Files reads shortcuts only when it starts |
| `MimeType=` in a user `.desktop` takes over defaults | GNOME | setup doesn't register file types |
| Explorer launches one process per selected file | Windows | Single instance merges launches within 1.5 s |
| Context menu hidden behind "Show more options" | Windows 11 | Documented. A first-level entry needs a signed app package. |

---

## Libraries

| Library | Used for | Licence |
|---|---|---|
| [Electron](https://www.electronjs.org) | the popup window, tray, shortcut | MIT |
| [MuPDF](https://mupdf.com) (`mupdf` npm, WebAssembly) | rendering PDF pages | AGPL-3.0 |
| [sharp](https://sharp.pixelplumbing.com) | combining, resizing, JPEG/PNG encoding | Apache-2.0 |
| [pdf-lib](https://pdf-lib.js.org) | building and merging PDFs | MIT |
| [docx](https://docx.js.org) | building Word files | MIT |
| [LibreOffice](https://www.libreoffice.org) (optional, external) | Office ↔ PDF, editable PDF → DOCX | MPL-2.0 |
