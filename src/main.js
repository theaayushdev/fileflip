// fileflip — Electron main process: one small glass popup, converts the files it is given.
import { app, BrowserWindow, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { kindOf } from "./kinds.js";
import { explorerSelection } from "./windows-selection.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TRAY_MODE = process.argv.includes("--tray"); // resident: owns the global shortcut (Windows / X11)
const HOTKEY = "Control+Alt+C";

if (process.platform === "linux") app.commandLine.appendSwitch("enable-transparent-visuals");

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let files = [];
let lastAdd = 0;
let busy = false;

/** Existing, supported files from a command line. */
function filesFrom(argv, cwd = process.cwd()) {
  return argv
    .filter((a) => !a.startsWith("-"))
    .map((a) => path.resolve(cwd, a))
    .filter((p) => kindOf(p) && fs.existsSync(p) && fs.statSync(p).isFile());
}

/** Several launches within a moment (Windows opens one process per selected file) join one batch. */
function addFiles(newFiles) {
  if (!newFiles.length) return;
  const now = Date.now();
  files = now - lastAdd < 1500 ? [...files, ...newFiles.filter((f) => !files.includes(f))] : newFiles;
  lastAdd = now;
  win?.webContents.send("files", files);
}

function createWindow() {
  const glass =
    process.platform === "darwin" ? { vibrancy: "hud", visualEffectState: "active", transparent: true }
    : process.platform === "win32" ? { backgroundMaterial: "acrylic", backgroundColor: "#00000000" }
    : { transparent: true, backgroundColor: "#00000000" };

  win = new BrowserWindow({
    width: 560,
    height: 340,
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: TRAY_MODE,
    show: false,
    title: "fileflip",
    icon: path.join(here, "ui", "icon.png"),
    ...glass,
    webPreferences: { preload: path.join(here, "preload.cjs"), sandbox: true, contextIsolation: true },
  });
  win.loadFile(path.join(here, "ui", "index.html"));
  win.once("ready-to-show", () => {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    win.setPosition(Math.round(workArea.x + (workArea.width - 560) / 2), Math.round(workArea.y + workArea.height * 0.28));
    win.show();
    win.focus();
    // Dev only: FILEFLIP_SCRIPT=/abs/path.js drives the window (screenshots, demo video). See scripts/.
    if (process.env.FILEFLIP_SCRIPT) import(process.env.FILEFLIP_SCRIPT).then((m) => m.default({ app, win }));
  });
  win.on("closed", () => (win = null));
}

function showPopup(newFiles = []) {
  files = [];
  lastAdd = 0;
  addFiles(newFiles);
  if (win) { win.webContents.send("files", files); win.show(); win.focus(); }
  else createWindow();
}

function closePopup() {
  if (busy) return;
  if (TRAY_MODE) win?.hide();
  else app.quit();
}

// ---------- conversion (in a plain Node child process) ----------

/** The real Node binary: passed by the launcher; falls back to Electron in Node mode. */
const NODE = process.env.FILEFLIP_NODE || process.execPath;

function runWorker(job) {
  return new Promise((resolve) => {
    const env = { ...process.env };
    if (NODE === process.execPath) env.ELECTRON_RUN_AS_NODE = "1";
    execFile(NODE, [path.join(here, "worker.js"), JSON.stringify(job)], { env, timeout: 180_000, maxBuffer: 1 << 20, windowsHide: true },
      (err, stdout) => {
        try { resolve(JSON.parse(stdout)); }
        catch { resolve({ ok: false, error: err ? err.message.split("\n")[0] : "Conversion failed." }); }
      });
  });
}

// ---------- IPC ----------

ipcMain.handle("get-files", () => files);
ipcMain.handle("set-files", (_e, list) => { files = list.filter((p) => kindOf(p) && fs.existsSync(p)); return files; });
ipcMain.handle("convert", async (_e, target, list, opts) => {
  busy = true;
  try {
    return await runWorker({ target, files: list, opts });
  } finally {
    busy = false;
  }
});
ipcMain.handle("show-in-folder", (_e, p) => shell.showItemInFolder(p));
ipcMain.handle("close", () => closePopup());

// ---------- lifecycle ----------

app.on("second-instance", (_e, argv, cwd) => {
  const incoming = filesFrom(argv.slice(1), cwd);
  if (win && win.isVisible() && Date.now() - lastAdd < 1500) addFiles(incoming);
  else showPopup(incoming);
});

app.whenReady().then(() => {
  if (TRAY_MODE) {
    const tray = new Tray(nativeImage.createFromPath(path.join(here, "ui", "icon.png")).resize({ width: 16, height: 16 }));
    tray.setToolTip(`fileflip — select files, press ${HOTKEY.replace("Control", "Ctrl")}`);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Open fileflip", click: () => showPopup() },
      { type: "separator" },
      { label: "Quit", click: () => { app.exit(0); } },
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

app.on("window-all-closed", () => { if (!TRAY_MODE) app.quit(); });
app.on("will-quit", () => globalShortcut.unregisterAll());
