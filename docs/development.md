# Developing fileflip

## Setup

```sh
git clone https://github.com/theaayushdev/fileflip.git
cd fileflip
npm ci
npm link            # optional: puts your working copy on PATH as `fileflip`
```

## Run from source

```sh
npm start                                  # empty drop window
npm start -- docs/samples/id-card.pdf      # with a file
node bin/fileflip.js docs/samples/*.png    # through the real launcher
```

Use a system with a working Chromium sandbox or the [Debian package](release.md). Run `npm test` for engine and security tests. On Linux with Xvfb and xauth, `scripts/check-popup.sh` runs the Electron smoke test on an isolated display.

## Test conversions without the window

```sh
node bin/fileflip.js convert img --max 300 docs/samples/id-card.pdf
node bin/fileflip.js convert pdf docs/samples/id-front.png docs/samples/id-back.jpg
node bin/fileflip.js convert docx docs/samples/id-card.pdf
```

Outputs land next to the inputs, in `docs/samples/`. They're git-ignored, so delete them when done.

### Checklist before a release

| Case | Expect |
|---|---|
| 2-page PDF → IMG, 300K | one JPG, pages side by side, ≤ 300 KB |
| 2-page PDF → IMG, Off | one PNG |
| 17-page PDF → IMG | 2-column grid (slow: ~30 s) |
| 2 images → PDF | 2 pages, each sized to its image, < 1 MB for phone photos |
| 2 images → DOCX | 2 pages, < 1 MB |
| 1 PDF → DOCX (LibreOffice installed) | editable text |
| 1 DOCX → PDF | needs LibreOffice. Clear error without it. |
| 1 PDF → PDF | smaller searchable copy or a message if already optimized |
| Files with spaces in names | work via shortcut and drag and drop |
| Same name already exists | `name (1).ext`, nothing overwritten |
| Files shortcut (Linux) | after `nautilus -q`, Ctrl+Alt+C opens the popup with the selection |
| Windows: right-click 3 files | one popup with all 3 |
| Windows: Ctrl+Alt+C in Explorer | popup with the Explorer selection |

## Project layout

```
bin/fileflip.js            the `fileflip` command (launch, setup, remove, convert)
src/main.js                Electron main process
src/preload.cjs            API exposed to the page
src/ui/                    popup: index.html, style.css, app.js, icon
src/jobs.js                worker startup, timeout and cancellation
src/worker.js              runs one conversion in plain Node
src/validate.js            input signatures, Office archive and size checks
src/scratch.js             private working directories and crash cleanup
src/clipboard.js           clipboard files and screenshots
src/share.js               local HTTP transfers with short-lived random links
src/release.js             detached signature verification
src/converter.js           conversion engine
src/kinds.js               file-type detection
src/windows-selection.js   Explorer selection via PowerShell
scripts/make-samples.js    generates docs/samples (fake ID card)
scripts/record.js          drives the real window for screenshots/video
scripts/make-media.js      builds docs/media (needs ffmpeg)
docs/                      documentation, samples, media
```

## Screenshots and demo video

The recorder captures the running app with transitions disabled for still frames. It uses the fictional documents in the samples directory.

```sh
node scripts/make-samples.js     # fake ID card → docs/samples
node scripts/make-media.js       # → docs/media/*.png, demo.mp4, demo.gif
```

`make-media.js` starts Electron with `FILEFLIP_SCRIPT=scripts/record.js`. That script runs inside the app: it switches light/dark, loads the sample files, moves and clicks with `sendInputEvent`, waits for real conversions and saves each state with `capturePage()`. `make-media.js` then:

1. puts each screenshot on a plain gradient backdrop,
2. renders 24 fps video frames: popup at native size, a caption, a drawn pointer gliding between keyframes, and the actual output image,
3. encodes `demo.mp4` (H.264) and `demo.gif` (800 px, 15 fps, 128 colours) with ffmpeg.

`FILEFLIP_SCRIPT` is a dev hook: when set, `main.js` imports that module and hands it the window. Nothing in it is used in normal runs.

## Before release

Run the [security checks](../SECURITY.md) and follow the [release guide](release.md) for builds and signing. Check the npm file list locally with `npm pack --dry-run`. Documentation images and sample files live in the repository.
