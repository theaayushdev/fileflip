#!/usr/bin/env node
// fileflip command line: launch the popup, set up the shortcut, or convert without a window.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SELF = fileURLToPath(import.meta.url);
const electronPath = () => require("electron");
const NAME = "Convert with fileflip";
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const HELP = `fileflip ${pkg.version} — flip files to PDF, DOCX or an image

  fileflip [files...]               open the popup (drop files in if none given)
  fileflip verify <package> <signature> <trusted-public-key>
  fileflip setup                    add the Ctrl+Alt+C shortcut and right-click menu
  fileflip remove                   undo setup
  fileflip convert <pdf|docx|img> [--max <KB>] <files...>
                                    convert without a window

Examples
  fileflip convert img --max 300 citizenship.pdf      → citizenship.jpg under 300 KB
  fileflip convert pdf front.jpg back.jpg             → front-combined.pdf
`;

/** GNOME on Wayland won't let an app place its window. Under XWayland it may, so the popup can open
 *  at the pointer as a normal-sized window (see "Window" in docs/how-it-works.md). */
function displayFlags() {
  return process.platform === "linux" && process.env.WAYLAND_DISPLAY ? ["--ozone-platform=x11"] : [];
}

function launch(args) {
  const child = spawn(electronPath(), [...displayFlags(), ROOT, ...args.map(f => path.resolve(f))], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, FILEFLIP_NODE: process.execPath },
    windowsHide: false,
  });
  child.unref();
}

// ---------- setup: Linux (GNOME Files) ----------

const linux = {
  scriptsDir: path.join(os.homedir(), ".local/share/nautilus/scripts"),
  accels: path.join(os.homedir(), ".config/nautilus/scripts-accels"),
  desktop: path.join(os.homedir(), ".local/share/applications/fileflip.desktop"),
  icon: path.join(os.homedir(), ".local/share/icons/hicolor/256x256/apps/fileflip.png"),
};


function setupLinux() {
  const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
  // 1. Files (Nautilus) script: right-click → Scripts → Convert with fileflip, plus Ctrl+Alt+C
  fs.mkdirSync(linux.scriptsDir, { recursive: true });
  const script = path.join(linux.scriptsDir, NAME);
  fs.writeFileSync(script, `#!/bin/bash
# Added by "fileflip setup". Remove with "fileflip remove".
set -f
IFS=$'\\n'
files=($NAUTILUS_SCRIPT_SELECTED_FILE_PATHS)
[ \${#files[@]} -eq 0 ] && files=("$@")
exec ${q(process.execPath)} ${q(SELF)} "\${files[@]}"
`, { mode: 0o755 });

  fs.mkdirSync(path.dirname(linux.accels), { recursive: true });
  const lines = fs.existsSync(linux.accels) ? fs.readFileSync(linux.accels, "utf8").split("\n").filter((l) => l && !l.endsWith(" " + NAME)) : [];
  lines.push(`<Control><Alt>c ${NAME}`);
  fs.writeFileSync(linux.accels, lines.join("\n") + "\n");

  // 2. App launcher entry. No MimeType on purpose: GNOME would make fileflip the default app for those files.
  fs.mkdirSync(path.dirname(linux.icon), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "src/ui/icon.png"), linux.icon);
  fs.mkdirSync(path.dirname(linux.desktop), { recursive: true });
  fs.writeFileSync(linux.desktop, `[Desktop Entry]
Type=Application
Name=fileflip
Comment=Flip files to PDF, DOCX or an image
Exec=${q(process.execPath)} ${q(SELF)} %F
Icon=fileflip
Terminal=false
Categories=Utility;
NoDisplay=false
`);
  try { execFileSync("update-desktop-database", [path.dirname(linux.desktop)], { stdio: "ignore" }); } catch {}

  // Files reads scripts-accels once per process and keeps running in the background after its
  // windows close, so the shortcut stays dead until it restarts. Quit it; it relaunches on demand.
  let filesReady = true;
  try {
    execFileSync("pgrep", ["-x", "nautilus"], { stdio: "ignore" }); // throws when Files isn't running: nothing to restart
    try { execFileSync("nautilus", ["-q"], { stdio: "ignore", timeout: 5000 }); } catch { filesReady = false; }
  } catch {}

  console.log(`✓ Set up for GNOME Files

  In Files: select files → Ctrl+Alt+C
            or right-click → Scripts → ${NAME}
  App menu: search "fileflip" to open the drop window

  ${filesReady ? "The shortcut works next time you open Files." : "Run: nautilus -q  (restarts Files so it picks up the shortcut)"}
  The shortcut works in Files windows, not on Desktop icons (use right-click there).`);
}

function removeLinux() {
  fs.rmSync(path.join(linux.scriptsDir, NAME), { force: true });
  if (fs.existsSync(linux.accels)) {
    const rest = fs.readFileSync(linux.accels, "utf8").split("\n").filter((l) => l && !l.endsWith(" " + NAME));
    fs.writeFileSync(linux.accels, rest.length ? rest.join("\n") + "\n" : "");
  }
  fs.rmSync(linux.desktop, { force: true });
  fs.rmSync(linux.icon, { force: true });
  console.log("✓ Removed fileflip shortcut and menu entries.");
}

// ---------- setup: Windows (Explorer) ----------

const REG_MENU = "HKCU\\Software\\Classes\\*\\shell\\fileflip";
const REG_RUN = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

function reg(args) { execFileSync("reg", args, { stdio: "ignore" }); }

function setupWindows() {
  const ELECTRON = electronPath();
  const icon = path.join(ROOT, "src", "ui", "icon.ico");
  const cmd = `"${ELECTRON}" "${ROOT}" "%1"`;
  reg(["add", REG_MENU, "/ve", "/d", NAME, "/f"]);
  reg(["add", REG_MENU, "/v", "MultiSelectModel", "/d", "Player", "/f"]);
  if (fs.existsSync(icon)) reg(["add", REG_MENU, "/v", "Icon", "/d", icon, "/f"]);
  reg(["add", REG_MENU + "\\command", "/ve", "/d", cmd, "/f"]);
  // Resident tray process that owns Ctrl+Alt+C, started at sign-in.
  reg(["add", REG_RUN, "/v", "fileflip", "/d", `"${ELECTRON}" "${ROOT}" --tray`, "/f"]);
  spawn(ELECTRON, [ROOT, "--tray"], { detached: true, stdio: "ignore", env: { ...process.env, FILEFLIP_NODE: process.execPath } }).unref();
  console.log(`✓ Set up for Windows Explorer

  In Explorer: select files → Ctrl+Alt+C
               or right-click → ${NAME}  (Windows 11: "Show more options")
  fileflip now starts with Windows and waits in the tray.`);
}

function removeWindows() {
  try { reg(["delete", REG_MENU, "/f"]); } catch {}
  try { reg(["delete", REG_RUN, "/v", "fileflip", "/f"]); } catch {}
  console.log("✓ Removed fileflip menu entry and startup item. Quit it from the tray if it is running.");
}

// ---------- main ----------

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === "-h" || cmd === "--help" || cmd === "help") {
  console.log(HELP);
} else if (cmd === "-v" || cmd === "--version") {
  console.log(pkg.version);
} else if (cmd === "verify") {
  const { verifyRelease } = await import("../src/release.js");
  try {
    if (rest.length !== 3) throw new Error("Expected package, signature and trusted public key.");
    await verifyRelease(...rest);
    console.log("Verified release signature. Check the version before installing.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
} else if (cmd === "setup") {
  if (process.platform === "linux") setupLinux();
  else if (process.platform === "win32") setupWindows();
  else console.log("Setup is available on Linux and Windows. On this system run: fileflip <files>");
} else if (cmd === "remove") {
  if (process.platform === "linux") removeLinux();
  else if (process.platform === "win32") removeWindows();
} else if (cmd === "convert") {
  const target = rest.shift();
  let maxKB = 0;
  const i = rest.indexOf("--max");
  if (i >= 0) {
    maxKB = Number(rest[i + 1]);
    if (target !== "img" || !Number.isSafeInteger(maxKB) || maxKB <= 0) {
      console.error("Use --max with img and a positive whole number of KB.");
      process.exit(1);
    }
    rest.splice(i, 2);
  }
  if (!["pdf", "docx", "img"].includes(target) || !rest.length) { console.log(HELP); process.exit(1); }
  const { startJob } = await import("../src/jobs.js");
  try {
    const job = startJob({ target, files: rest, opts: { maxKB }, preview: false });
    process.once("SIGINT", () => job.cancel());
    process.once("SIGTERM", () => job.cancel());
    const { ok, out, error } = await job.result;
    if (!ok) throw new Error(error);
    console.log(`✓ ${out}  (${Math.round(fs.statSync(out).size / 1024)} KB)`);
  } catch (err) {
    console.error("✗ " + err.message);
    process.exit(1);
  }
} else {
  launch(process.argv.slice(2));
}
