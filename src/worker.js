// Runs one conversion in plain Node (sharp and Electron's bundled GLib don't mix on Linux).
// Usage: node worker.js '<json {target, files, opts}>'  → prints JSON result on stdout.
import fs from "node:fs";
import path from "node:path";
import { convert } from "./converter.js";

const { target, files, opts } = JSON.parse(process.argv[2]);
try {
  const out = await convert(target, files, opts);
  process.stdout.write(JSON.stringify({ ok: true, out, name: path.basename(out), size: fs.statSync(out).size }));
} catch (err) {
  process.stdout.write(JSON.stringify({ ok: false, error: err.message }));
}
