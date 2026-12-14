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
// On a Wayland desktop the launcher runs us through XWayland (--ozone-platform=x11): there an app may
// place its window, but XWayland only knows where the pointer is while it is over one of its windows.
const XWAYLAND = process.platform === "linux" && !!process.env.WAYLAND_DISPLAY;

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

async function createWindow() {
  const p = await pointer();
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
  win.loadFile(path.join(here, "ui", "index.html"));
  win.once("ready-to-show", () => {
    placeAt(p);
    win.show();
    win.focus();
    // Dev only: FILEFLIP_SCRIPT=/abs/path.js drives the window (screenshots, demo video). See scripts/.
    if (process.env.FILEFLIP_SCRIPT) import(process.env.FILEFLIP_SCRIPT).then((m) => m.default({ app, win }));
  });
  win.on("closed", () => (win = null));
}

async function showPopup(newFiles = []) {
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
// startDrag runs its own loop and returns when the drag is over.
ipcMain.on("drag-out", (e, list) => {
  const dragged = (Array.isArray(list) ? list : [list]).filter((f) => f && fs.existsSync(f));
  if (!dragged.length) return;
  const icon = nativeImage.createFromPath(path.join(here, "ui", "icon.png")).resize({ width: 48, height: 48 });
  try { e.sender.startDrag(dragged.length === 1 ? { file: dragged[0], icon } : { files: dragged, icon }); }
  finally {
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

app.on("window-all-closed", () => { if (!TRAY_MODE && !probing) app.quit(); });
app.on("will-quit", () => { globalShortcut.unregisterAll(); stopShare(); });
