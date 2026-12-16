// Native file references let file managers paste the result as a file.
import { app, clipboard, ClipboardItem } from "electron";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeScratch, removeScratch } from "./scratch.js";
import { promisify } from "node:util";

const run = promisify(execFile);
const uriList = "text/uri-list";
const gnome = "x-special/gnome-copied-files";
const raw = type => `electron application/osclipboard;format="${type}"`;

// Windows uses CF_HDROP. Pass filenames as data, never as PowerShell code.
async function windowsFiles(files) {
  const script = `
    Add-Type -AssemblyName System.Windows.Forms
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $ErrorActionPreference = 'Stop'
    if ($env:FILEFLIP_COPY) {
      $list = New-Object System.Collections.Specialized.StringCollection
      $list.AddRange([string[]](ConvertFrom-Json $env:FILEFLIP_COPY))
      [Windows.Forms.Clipboard]::SetFileDropList($list)
    } else {
      [Windows.Forms.Clipboard]::GetFileDropList()
    }`;
  const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", script], {
    windowsHide: true, timeout: 5000, env: { ...process.env, FILEFLIP_COPY: JSON.stringify(files) ?? "" },
  });
  return stdout.split(/\r?\n/).filter(Boolean);
}

export async function copyFiles(files) {
  if (process.platform === "win32") return windowsFiles(files);
  const urls = files.map(file => pathToFileURL(file).href);
  await clipboard.write([new ClipboardItem({
    [raw(uriList)]: new Blob([urls.join("\r\n") + "\r\n"]),
    [raw(gnome)]: new Blob(["copy\n" + urls.join("\n")]),
  })]);
}

let scratch;
let sequence = 0;

export function clearScreenshots() {
  removeScratch(scratch);
  scratch = undefined;
}

export function screenshotOutput(file) {
  if (!scratch || path.dirname(file) !== scratch) return undefined;
  const dir = app.getPath("downloads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function pasteFiles() {
  if (process.platform === "win32") {
    const files = await windowsFiles();
    if (files.length) return files;
  }
  for (const item of await clipboard.read()) {
    const type = item.types.find(t => [uriList, gnome, raw(uriList), raw(gnome)].includes(t));
    if (type) {
      const lines = (await (await item.getType(type)).text()).split(/\r?\n/);
      return lines.filter(line => line.startsWith("file:")).map(line => fileURLToPath(line));
    }
    if (item.types.includes("image/png")) {
      const png = await item.getType("image/png");
      if (png.size > 64 * 1024 * 1024) throw new Error("Image too large.");
      const bytes = Buffer.from(await png.arrayBuffer());
      scratch ??= makeScratch();
      const file = path.join(scratch, `Screenshot-${++sequence}.png`);
      fs.writeFileSync(file, bytes, { mode: 0o600, flag: "wx" });
      return [file];
    }
  }
  return [];
}
