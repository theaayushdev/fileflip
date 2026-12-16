import { spawn, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sweepScratch } from "./scratch.js";

const worker = fileURLToPath(new URL("worker.js", import.meta.url));
const windows = process.platform === "win32";

// Keep filenames out of process listings. Kill the whole group, including LibreOffice.
export function startJob(job, timeout = 180000) {
  const env = { ...process.env };
  const node = process.versions.electron ? env.FILEFLIP_NODE || process.execPath : process.execPath;
  if (process.versions.electron && node === process.execPath) env.ELECTRON_RUN_AS_NODE = "1";
  const child = spawn(node, ["--max-old-space-size=512", worker], {
    env, detached: !windows, windowsHide: true, stdio: ["pipe", "pipe", "ignore"],
  });
  let reason;
  function cancel(message = "Cancelled.") {
    if (reason || !child.pid || child.exitCode !== null || child.signalCode) return;
    reason = message;
    if (windows) {
      execFile("taskkill.exe", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true },
        error => { if (error) child.kill(); });
    } else {
      try { process.kill(-child.pid, "SIGKILL"); }
      catch { child.kill("SIGKILL"); }
    }
  }
  const result = new Promise(resolve => {
    let output = "";
    const timer = setTimeout(() => cancel("Conversion timed out."), timeout);
    child.once("error", () => { reason = "Could not start the converter."; });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      if (output.length < 1048576) output += chunk;
      else cancel("Unexpected worker response.");
    });
    child.on("close", () => {
      clearTimeout(timer);
      sweepScratch();
      if (!reason) {
        try { return resolve(JSON.parse(output)); }
        catch { reason = "Conversion stopped. Try a smaller file."; }
      }
      resolve({ ok: false, error: reason });
    });
    child.stdin.on("error", () => {}); // worker may exit before reading a cancelled job
    child.stdin.end(JSON.stringify(job));
  });
  return { cancel, result };
}
