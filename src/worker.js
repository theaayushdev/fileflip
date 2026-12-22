// Runs one conversion in plain Node (sharp and Electron's bundled GLib don't mix on Linux).
// Receives one JSON job on stdin and prints its result on stdout.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { convert, thumbnail } from "./converter.js";

process.stdin.setEncoding("utf8");
let input = "";
for await (const chunk of process.stdin) input += chunk;
const { target, files, opts, preview = true } = JSON.parse(input);
try {
  const out = await convert(target, files, opts);
  let thumb = null;
  try { if (preview) thumb = await thumbnail(out); } catch {} // a preview is a nicety; never fail the job over it
  let pixels = null;
  if (target === "img") try {
    const { width, height, orientation } = await sharp(out).metadata();
    pixels = orientation >= 5 ? [height, width] : [width, height];
  } catch {}
  process.stdout.write(JSON.stringify({ ok: true, out, pixels, name: path.basename(out), size: fs.statSync(out).size, thumb }));
} catch (err) {
  process.stdout.write(JSON.stringify({ ok: false, error: err.message }));
}
