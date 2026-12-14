# Developing fileflip

## Setup

```sh
git clone https://github.com/theaayushdev/fileflip.git
cd fileflip
npm install
npm link            # optional: puts your working copy on PATH as `fileflip`
```

## Run from source

```sh
npm start                                  # empty drop window
npm start -- docs/samples/id-card.pdf      # with a file
node bin/fileflip.js docs/samples/*.png    # through the real launcher
```

On Ubuntu, if Electron complains about `chrome-sandbox`, use the launcher (it adds `--no-sandbox`) or run `npx electron --no-sandbox . <files>`.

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
| 1 PDF → PDF | button disabled: "Already a PDF" |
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
src/worker.js              runs one conversion in plain Node
src/converter.js           conversion engine
src/kinds.js               file-type detection
src/windows-selection.js   Explorer selection via PowerShell
scripts/make-samples.js    generates docs/samples (fake ID card)
scripts/record.js          drives the real window for screenshots/video
scripts/make-media.js      builds docs/media (needs ffmpeg)
docs/                      documentation, samples, media
```

## Screenshots and demo video

All images and the video in the docs come from the **real app**, not mock-ups:

```sh
node scripts/make-samples.js     # fake ID card → docs/samples
node scripts/make-media.js       # → docs/media/*.png, demo.mp4, demo.gif
```

`make-media.js` starts Electron with `FILEFLIP_SCRIPT=scripts/record.js`. That script runs inside the app: it switches light/dark, loads the sample files, moves and clicks with `sendInputEvent`, waits for real conversions and saves each state with `capturePage()`. `make-media.js` then:

1. puts each screenshot on a plain gradient backdrop,
2. renders 24 fps video frames: popup scaled 1.5×, a caption, a drawn pointer gliding between keyframes, and the actual output image,
3. encodes `demo.mp4` (H.264) and `demo.gif` (800 px, 15 fps, 128 colours) with ffmpeg.

`FILEFLIP_SCRIPT` is a dev hook: when set, `main.js` imports that module and hands it the window. Nothing in it is used in normal runs.

## Publishing to npm

```sh
npm login
npm version patch          # or minor / major
npm publish
```

`package.json` → `files` limits the package to `bin/`, `src/` and `README.md` (~55 KB). Docs media and samples stay on GitHub only.
