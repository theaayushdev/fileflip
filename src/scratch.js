import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const local = path.join(process.env.LOCALAPPDATA || os.homedir(), ".fileflip", "scratch");
const snap = path.join(os.homedir(), "snap", "libreoffice", "common", "fileflip-tmp");
const prefix = "private-";

export function makeScratch(forSnap = false) {
  const root = forSnap ? snap : local;
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  return fs.mkdtempSync(path.join(root, prefix + process.pid + "-"));
}

export function removeScratch(dir) {
  if (!dir) return;
  try { fs.rmSync(dir, { recursive: true, force: true }); }
  catch { /* Retry abandoned directories at the next startup. */ }
}

// Only clean our own randomly named directories after the owning process exits.
export function sweepScratch(roots = [local, snap]) {
  for (const root of roots) {
    let entries;
    try { entries = fs.readdirSync(root, { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      const match = /^private-([1-9]\d*)-[a-zA-Z0-9]{6}$/.exec(entry.name);
      if (!entry.isDirectory() || !match) continue;
      try { process.kill(Number(match[1]), 0); }
      catch (error) {
        if (error.code === "ESRCH") removeScratch(path.join(root, entry.name));
      }
    }
  }
}
