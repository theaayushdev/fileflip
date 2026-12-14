// Runs one conversion in plain Node (sharp and Electron's bundled GLib don't mix on Linux).
// Usage: node worker.js '<json {target, files, opts}>'  → prints JSON result on stdout.
import fs from "node:fs";
import path from "node:path";
import { convert, thumbnail } from "./converter.js";

const { target, files, opts } = JSON.parse(process.argv[2]);
try {
  const out = await convert(target, files, opts);
  let thumb = null;
  try { thumb = await thumbnail(out); } catch {} // a preview is a nicety; never fail the job over it
  process.stdout.write(JSON.stringify({ ok: true, out, name: path.basename(out), size: fs.statSync(out).size, thumb }));
} catch (err) {
  process.stdout.write(JSON.stringify({ ok: false, error: err.message }));
}
