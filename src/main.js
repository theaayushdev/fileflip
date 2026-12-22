// fileflip — Electron main process: one small glass popup, converts the files it is given.
import { app, BrowserWindow, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage, screen, dialog } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startShare, localNetwork } from "./share.js";
import { startJob } from "./jobs.js";
import { sweepScratch } from "./scratch.js";
import { MAX_FILES } from "./validate.js";
import { pasteFiles, copyFiles, clearScreenshots, screenshotOutput } from "./clipboard.js";
import { EXTENSIONS, IMAGE_FORMATS, kindOf } from "./kinds.js";
import { explorerSelection } from "./windows-selection.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TRAY_MODE = process.argv.includes("--tray"); // resident: owns the global shortcut (Windows / X11)
const HOTKEY = "Control+Alt+C";
const WIN = { w: 512, h: 456 };     // matches .stage in ui/style.css
const CARD = { x: 124, y: 232 };    // centre of the file card inside the stage: it opens under the pointer
// On a Wayland desktop the launcher runs us through XWayland (--ozone-platform=x11): there an app may
// place its window, but XWayland only knows where the pointer is while it is over one of its windows.
const XWAYLAND = process.platform === "linux" && !!process.env.WAYLAND_DISPLAY;

app.enableSandbox();
if (process.platform === "linux") app.commandLine.appendSwitch("enable-transparent-visuals");

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let files = [];
let lastAdd = 0;
let output = null;
let active = null;
let sharing = null;
const uiURL = pathToFileURL(path.join(here, "ui", "index.html")).href;

/** Existing, supported files from a command line. */
function filesFrom(argv, cwd = process.cwd()) {
  return argv
    .filter((a) => !a.startsWith("-"))
    .map((a) => path.resolve(cwd, a))
    .filter(p => {
      try { return kindOf(p) && fs.lstatSync(p).isFile(); }
      catch { return false; }
    });
}

/** Several launches within a moment (Windows opens one process per selected file) join one batch. */
function addFiles(newFiles) {
  if (!newFiles.length) return;
  stopShare();
  output = null;
  const now = Date.now();
  files = now - lastAdd < 1500 ? [...files, ...newFiles.filter((f) => !files.includes(f))] : newFiles;
  lastAdd = now;
  win?.webContents.send("files", files);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let probing = false;

/** Where the pointer is. Under XWayland, flash a see-through window over every screen for a moment:
 *  as soon as the pointer is over it, XWayland learns the real position. */
async function pointer() {
  const before = screen.getCursorScreenPoint();
  if (!XWAYLAND) return before;
  const all = screen.getAllDisplays().map((d) => d.bounds);
  const x = Math.min(...all.map((b) => b.x)), y = Math.min(...all.map((b) => b.y));
  const w = Math.max(...all.map((b) => b.x + b.width)) - x, h = Math.max(...all.map((b) => b.y + b.height)) - y;
  probing = true;
  const probe = new BrowserWindow({
    x, y, width: w, height: h, show: false, frame: false, transparent: true, backgroundColor: "#00000000",
    hasShadow: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, enableLargerThanScreen: true,
  });
  try {
    await probe.loadURL("data:text/html,<body style='background:transparent'></body>");
    probe.showInactive();
    let p = before;
    for (let t = 0; t < 8; t++) { // usually right after ~30 ms
      await wait(25);
      p = screen.getCursorScreenPoint();
      if (p.x !== before.x || p.y !== before.y) break;
    }
    return p;
  } catch {
    return before;
  } finally {
    probe.destroy();
    probing = false;
  }
}

/** Put the popup so the file card sits under the pointer, kept inside the screen. */
function placeAt(p) {
  const { workArea: wa } = screen.getDisplayNearestPoint(p);
  const clamp = (v, lo, hi) => Math.round(Math.min(Math.max(v, lo), hi));
  win.setPosition(clamp(p.x - CARD.x, wa.x, wa.x + wa.width - WIN.w), clamp(p.y - CARD.y, wa.y, wa.y + wa.height - WIN.h));
}

function createWindow() {
  // Let the renderer start while XWayland locates the pointer.
  const position = pointer();
  // Fully transparent: the page paints only the card, the bands and the size bar, so a system
  // material (acrylic / vibrancy) would show as a rectangle around them.
  win = new BrowserWindow({
    width: WIN.w,
    height: WIN.h,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: TRAY_MODE,
    show: false,
    title: "fileflip",
    icon: path.join(here, "ui", "icon.png"),
    webPreferences: { preload: path.join(here, "preload.cjs"), sandbox: true, contextIsolation: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.webContents.on("will-attach-webview", e => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  win.webContents.session.setPermissionCheckHandler(() => false);
  win.webContents.on("render-process-gone", stopShare);
  win.on("minimize", () => {
    if (sharing) {
      stopShare();
      win.webContents.send("share-expired");
    }
  });
  win.loadURL(uiURL);
  win.once("ready-to-show", async () => {
    const p = await position;
    if (!win) return;
    placeAt(p);
    win.show();
    win.focus();
    // Dev only: FILEFLIP_SCRIPT=/abs/path.js drives the window (screenshots, demo video). See scripts/.
    if (process.env.FILEFLIP_SCRIPT && fs.existsSync(path.join(here, "../scripts/record.js"))) import(process.env.FILEFLIP_SCRIPT).then((m) => m.default({ app, win, showPopup }));
  });
  if (TRAY_MODE) win.on("restore", () => win.setSkipTaskbar(true));
  win.on("closed", () => { stopShare(); active?.cancel(); win = null; });
}

async function showPopup(newFiles = []) {
  if (win?.isMinimized()) {
    win.restore();
    win.focus();
    if (!newFiles.length) return;
  }
  stopShare();
  output = null;
  files = [];
  lastAdd = 0;
  addFiles(newFiles);
  if (!win) return createWindow();
  win.webContents.send("files", files);
  if (!win.isVisible()) placeAt(await pointer());
  win.show();
  win.focus();
}

function closePopup() {
  if (active) return active.cancel();
  stopShare();
  clearScreenshots();
  files = [];
  output = null;
  lastAdd = 0;
  if (TRAY_MODE) win?.hide();
  else app.quit();
}

// Only the bundled main frame can call privileged handlers.
function trusted(e) {
  return win && !win.isDestroyed() && e.senderFrame && e.sender === win.webContents &&
    e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === uiURL;
}

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error("Untrusted window");
    return fn(...args);
  });
}

function allowed(list, sources = [...files, output]) {
  return Array.isArray(list) && list.length > 0 && list.length <= MAX_FILES &&
    list.every(f => typeof f === "string" && sources.includes(f)) &&
    filesFrom(list).length === list.length;
}

function stopShare() {
  sharing?.abort();
  sharing = null;
}

function select(list) {
  if (active || !Array.isArray(list) || list.length > MAX_FILES) return files;
  stopShare();
  output = null;
  files = filesFrom([...new Set(list)]);
  return files;
}

handle("get-files", () => files);
handle("set-files", list => {
  if (!Array.isArray(list) || !list.every(f => files.includes(f))) return files;
  return select(list);
});
// This IPC is sent only by the isolated preload with native File objects.
handle("drop-files", paths => {
  if (!Array.isArray(paths) || !paths.every(p => typeof p === "string" && path.isAbsolute(p))) return files;
  return select([...files, ...paths]);
});
handle("paste-files", async () => {
  const selection = files;
  const paths = filesFrom(await pasteFiles());
  if (selection !== files || !paths.length || !win?.isVisible()) return files;
  return select([...files, ...paths]);
});
let browsing = false;
handle("browse-files", async () => {
  if (browsing || active) return files;
  browsing = true;
  try {
    // Some Linux dialogs match extensions case-sensitively, and iPhones write .HEIC.
    const extensions = process.platform === "linux" ? EXTENSIONS.flatMap(e => [e, e.toUpperCase()]) : EXTENSIONS;
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: "Add files",
      buttonLabel: "Add",
      defaultPath: files.length && !screenshotOutput(files[0]) ? path.dirname(files[0]) : app.getPath("home"),
      filters: [{ name: "Supported files", extensions }],
      properties: ["openFile", "multiSelections"],
    });
    return canceled || !filePaths.length ? files : select([...files, ...filePaths]);
  } finally { browsing = false; }
});
handle("copy-files", async list => {
  if (!allowed(list)) throw new Error("Select a file first.");
  await copyFiles(list);
});
handle("convert", async (target, list, opts) => {
  if (active) return { ok: false, error: "Already converting." };
  if (!["pdf","img","docx"].includes(target) || !allowed(list, files) ||
      list.length !== files.length || !list.every((f,i) => f === files[i]) ||
      (opts?.format !== undefined && (target !== "img" || !IMAGE_FORMATS.includes(opts.format))) ||
      !Number.isInteger(opts?.maxKB) || opts.maxKB < 0 || opts.maxKB > 999999) {
    return { ok: false, error: "Check the selected files and size." };
  }
  stopShare();
  const selection = files;
  active = startJob({ target, files, opts: { maxKB: opts.maxKB, format: opts.format, outputDir: screenshotOutput(files[0]) } });
  try {
    const res = await active.result;
    if (res.ok && files === selection) output = res.out;
    return res;
  } finally { active = null; }
});
handle("cancel", () => active?.cancel());
handle("show-in-folder", p => { if (allowed([p])) shell.showItemInFolder(p); });
handle("file-sizes", list => allowed(list) ? list.map(f => fs.statSync(f, {throwIfNoEntry:false})?.size ?? 0) : []);
ipcMain.on("drag-out", (event, list) => {
  if (!trusted(event)) return;
  try {
    if (!allowed(list)) return;
    const icon = nativeImage.createFromPath(path.join(here, "ui", "icon.png")).resize({ width: 48, height: 48 });
    event.sender.startDrag(list.length === 1 ? { file: list[0], icon } : { files: list, icon });
  } finally { win?.webContents.send("drag-done"); }
});

handle("share", async list => {
  stopShare();
  if (!allowed(list)) return { ok: false, error: "File unavailable." };
  if (!localNetwork()) return { ok: false, error: "Use a private network." };
  const controller = new AbortController();
  sharing = controller;
  try {
    const { qr } = await startShare(list, {
      signal: controller.signal,
      onSent: remaining => {
        if (!controller.signal.aborted) win?.webContents.send("share-sent", remaining);
      },
      onExpiry: () => win?.webContents.send("share-expired"),
    });
    return { ok: true, qr };
  } catch {
    return { ok: false, error: "Sharing unavailable." };
  }
});
handle("stop-share", stopShare);
handle("minimize", () => {
  if (TRAY_MODE) win.setSkipTaskbar(false);
  win.minimize();
});
handle("close", closePopup);

// Moving the popup: main follows the real pointer, since page coordinates lag behind a moving window.
let grip = null;
ipcMain.on("move-start", event => {
  if (!trusted(event)) return;
  const p = screen.getCursorScreenPoint(), [x, y] = win.getPosition();
  grip = { x: p.x - x, y: p.y - y };
});
ipcMain.on("move", event => {
  if (!trusted(event) || !grip) return;
  const p = screen.getCursorScreenPoint();
  // setBounds, not setPosition: with display scaling on Windows the size would creep up.
  win.setBounds({ x: p.x - grip.x, y: p.y - grip.y, width: WIN.w, height: WIN.h });
});
ipcMain.on("move-end", event => { if (trusted(event)) grip = null; });

// ---------- lifecycle ----------

app.on("second-instance", (_e, argv, cwd) => {
  const incoming = filesFrom(argv.slice(1), cwd);
  if (win && !win.isMinimized() && Date.now() - lastAdd < 1500) addFiles(incoming);
  else showPopup(incoming);
});

app.whenReady().then(() => {
  sweepScratch();
  if (TRAY_MODE) {
    const tray = new Tray(nativeImage.createFromPath(path.join(here, "ui", "icon.png")).resize({ width: 16, height: 16 }));
    tray.setToolTip(`fileflip — select files, press ${HOTKEY.replace("Control", "Ctrl")}`);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Open fileflip", click: () => showPopup() },
      { type: "separator" },
      { label: "Quit", click: () => { app.quit(); } },
    ]));
    tray.on("click", () => showPopup());
    globalShortcut.register(HOTKEY, async () => {
      // Read the Explorer selection before our window takes focus.
      const selected = process.platform === "win32" ? await explorerSelection() : [];
      showPopup(selected.filter((p) => kindOf(p)));
    });
    return; // stay in the tray until the shortcut is pressed
  }
  showPopup(filesFrom(process.argv.slice(1)));
});

app.on("window-all-closed", () => { if (!TRAY_MODE && !probing) app.quit(); });
app.on("will-quit", () => { globalShortcut.unregisterAll(); active?.cancel(); stopShare(); clearScreenshots(); });
