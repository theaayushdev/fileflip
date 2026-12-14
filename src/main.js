// fileflip — Electron main process: one small glass popup, converts the files it is given.
import { app, BrowserWindow, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage, screen } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import http from "node:http";
import os from "node:os";
import crypto from "node:crypto";
import QRCode from "qrcode";
import { kindOf } from "./kinds.js";
import { explorerSelection } from "./windows-selection.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TRAY_MODE = process.argv.includes("--tray"); // resident: owns the global shortcut (Windows / X11)
const HOTKEY = "Control+Alt+C";
const WIN = { w: 512, h: 456 };     // matches .stage in ui/style.css
const CARD = { x: 124, y: 232 };    // centre of the file card inside the stage: it opens under the pointer
// GNOME on Wayland won't let an app place its window or read the pointer. There, the window covers
// the work area (transparent) and the page puts the popup where the pointer first shows up.
const OVERLAY = process.platform === "linux" && !!process.env.WAYLAND_DISPLAY && !process.env.FILEFLIP_NO_OVERLAY;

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
  // Fully transparent everywhere: the page paints only the card and the three bands, so a system
  // material (acrylic / vibrancy) would show as a rectangle around them.
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  win = new BrowserWindow({
    width: OVERLAY ? workArea.width : WIN.w,
    height: OVERLAY ? workArea.height : WIN.h,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    frame: false,
    resizable: OVERLAY, // maximize() needs it
    maximizable: OVERLAY,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: TRAY_MODE,
    show: false,
    title: "fileflip",
    icon: path.join(here, "ui", "icon.png"),
    webPreferences: { preload: path.join(here, "preload.cjs"), sandbox: true, contextIsolation: true },
  });
  win.loadFile(path.join(here, "ui", "index.html"), { query: OVERLAY ? { overlay: "1" } : {} });
  win.once("ready-to-show", () => {
    if (OVERLAY) {
      // tell the page once the window is on screen at its final size: only then are pointer positions right
      let told = false;
      const tell = () => { if (!told && win) { told = true; win.webContents.send("shown"); } };
      win.once("maximize", () => setTimeout(tell, 30));
      setTimeout(tell, 400);
      win.maximize();
    } else {
      const cur = screen.getCursorScreenPoint();
      const { workArea: wa } = screen.getDisplayNearestPoint(cur);
      const clamp = (v, lo, hi) => Math.round(Math.min(Math.max(v, lo), hi));
      win.setPosition(clamp(cur.x - CARD.x, wa.x, wa.x + wa.width - WIN.w), clamp(cur.y - CARD.y, wa.y, wa.y + wa.height - WIN.h));
    }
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
  if (win) {
    win.webContents.send("files", files);
    win.show();
    win.focus();
    if (OVERLAY) setTimeout(() => win?.webContents.send("shown"), 120);
  }
  else createWindow();
}

function closePopup() {
  if (busy) return;
  stopShare();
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

// ---------- drag the result out ----------
// On Wayland the overlay window covers the screen, so drops would land on it: make it click-through
// for the drag. startDrag runs its own loop and returns when the drag is over.
ipcMain.on("drag-out", (e, list) => {
  const dragged = (Array.isArray(list) ? list : [list]).filter((f) => f && fs.existsSync(f));
  if (!dragged.length) return;
  const icon = nativeImage.createFromPath(path.join(here, "ui", "icon.png")).resize({ width: 48, height: 48 });
  if (OVERLAY) win?.setIgnoreMouseEvents(true);
  try { e.sender.startDrag(dragged.length === 1 ? { file: dragged[0], icon } : { files: dragged, icon }); }
  finally {
    if (OVERLAY) win?.setIgnoreMouseEvents(false);
    win?.webContents.send("drag-done");
  }
});

// ---------- send to phone: a one-file download link on the local network, as a QR code ----------
let share = null;

function stopShare() {
  if (!share) return;
  clearTimeout(share.timer);
  share.server.close();
  share.server.closeAllConnections?.();
  share = null;
}

/** This machine's address on the Wi-Fi / Ethernet network (skips Docker, VM and VPN bridges). */
function lanAddress() {
  const skip = /^(lo|docker|br-|veth|virbr|vmnet|vboxnet|tun|tap|wg|zt|tailscale)/i;
  const all = Object.entries(os.networkInterfaces())
    .filter(([name]) => !skip.test(name))
    .flatMap(([name, addrs]) => (addrs || []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => ({ name, ip: a.address })));
  const isPrivate = (ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return (all.find((a) => isPrivate(a.ip) && /^(wl|en|eth|Wi-Fi|Ethernet)/i.test(a.name)) || all.find((a) => isPrivate(a.ip)) || all[0])?.ip;
}

const MIME = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

const esc = (t) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One file: the QR opens a direct download. Several: a small page with one link per file. */
function phonePage(names, token) {
  const rows = names.map((n, i) => `<a href="/${token}/${i}/${encodeURIComponent(n)}" download>${esc(n)}</a>`).join("");
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>fileflip</title>
<style>body{font:16px system-ui,sans-serif;margin:0;padding:24px;background:#fff;color:#0a0a0a}@media(prefers-color-scheme:dark){body{background:#141414;color:#f5f5f5}a{border-color:#333!important}}
h1{font-size:15px;font-weight:600;color:#888;margin:0 0 16px}a{display:block;padding:16px;margin-bottom:10px;border:1px solid #ddd;border-radius:12px;color:inherit;text-decoration:none;word-break:break-all}</style>
<h1>fileflip · ${names.length} files</h1>${rows}`;
}

ipcMain.handle("share", async (_e, list) => {
  stopShare();
  const shared = (Array.isArray(list) ? list : [list]).filter((f) => f && fs.existsSync(f));
  if (!shared.length) return { ok: false, error: "The file is gone." };
  const ip = lanAddress();
  if (!ip) return { ok: false, error: "Not connected to a network." };
  const names = shared.map((f) => path.basename(f));
  const token = crypto.randomBytes(12).toString("base64url"); // the link can't be guessed by others on the network
  const one = shared.length === 1;
  const route = one ? `/${token}/${encodeURIComponent(names[0])}` : `/${token}/`;
  const send = (res, i) => {
    let size;
    try { size = fs.statSync(shared[i]).size; } catch { res.writeHead(410); return res.end(); }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(names[i]).slice(1).toLowerCase()] || "application/octet-stream",
      "Content-Length": size,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(names[i])}`,
      "Cache-Control": "no-store",
    });
    fs.createReadStream(shared[i]).pipe(res).on("finish", () => win?.webContents.send("share-sent"));
  };
  const server = http.createServer((req, res) => {
    if (req.method !== "GET") { res.writeHead(405); return res.end(); }
    if (one && req.url === route) return send(res, 0);
    if (!one && req.url === route) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(phonePage(names, token));
    }
    const m = !one && req.url.match(new RegExp(`^/${token}/(\\d+)/`));
    if (m && shared[+m[1]] && req.url === `/${token}/${m[1]}/${encodeURIComponent(names[+m[1]])}`) return send(res, +m[1]);
    res.writeHead(404);
    res.end();
  });
  try {
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, ip, resolve); });
  } catch (err) {
    return { ok: false, error: "Couldn't share: " + err.message };
  }
  const url = `http://${ip}:${server.address().port}${route}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  share = { server, timer: setTimeout(stopShare, 10 * 60_000) }; // links last 10 minutes at most
  return { ok: true, url, qr: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64") };
});
ipcMain.handle("file-sizes", (_e, list) => list.map((f) => { try { return fs.statSync(f).size; } catch { return 0; } }));
ipcMain.handle("stop-share", () => stopShare());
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
app.on("will-quit", () => { globalShortcut.unregisterAll(); stopShare(); });
