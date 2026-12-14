// Builds docs/media: screenshots + demo video (MP4 and GIF) from the real app.
//   node scripts/make-samples.js && node scripts/make-media.js     (needs ffmpeg)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, "..");
const MEDIA = path.join(ROOT, "docs/media");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fileflip-media-"));
const RAW = path.join(TMP, "raw");
const WORK = path.join(TMP, "Documents"); // folder name shows in the popup
const FRAMES = path.join(TMP, "frames");
[RAW, WORK, FRAMES, MEDIA].forEach((d) => fs.mkdirSync(d, { recursive: true }));
for (const f of fs.readdirSync(path.join(ROOT, "docs/samples"))) fs.copyFileSync(path.join(ROOT, "docs/samples", f), path.join(WORK, f));

// 1. record
console.log("recording…");
execFileSync(require("electron"), ["--no-sandbox", `--user-data-dir=${path.join(TMP, "profile")}`, ROOT], {
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, FILEFLIP_NO_OVERLAY: "1", FILEFLIP_SCRIPT: path.join(ROOT, "scripts/record.js"), FILEFLIP_OUT: RAW, FILEFLIP_WORK: WORK, FILEFLIP_NODE: process.execPath },
  timeout: 120_000,
});

// 2. screenshots on a quiet backdrop
const W = 1280, H = 720, SCALE = 1; // popup is 512×456 and fits under the captions at 1:1
const backdrop = (theme, w, h) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${theme === "dark"
    ? '<stop offset="0" stop-color="#2b3140"/><stop offset="1" stop-color="#151821"/>'
    : '<stop offset="0" stop-color="#e8edf5"/><stop offset="1" stop-color="#cfd8e6"/>'}</linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/></svg>`);

for (const f of fs.readdirSync(RAW).filter((f) => f.endsWith(".png"))) {
  const theme = f.startsWith("dark") ? "dark" : "light";
  const win = await sharp(path.join(RAW, f)).resize({ width: 512 }).toBuffer();
  const { width, height } = await sharp(win).metadata();
  await sharp(backdrop(theme, width + 40, height + 20))
    .composite([{ input: win, left: 20, top: 10 }])
    .png().toFile(path.join(MEDIA, f));
}
console.log("screenshots done");

// 3. video frames
const { frames } = JSON.parse(fs.readFileSync(path.join(RAW, "manifest.json"), "utf8"));
const FPS = 24;
const CAPTIONS = {
  1: ["Select a PDF in Files, press Ctrl+Alt+C", "set a size limit, click IMG"],
  2: ["Saved next to the original", "both pages side by side, under 300 KB"],
  3: ["Two photos selected", "PDF merges them into one file"],
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const caption = (scene) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="120">
  <text x="${W / 2}" y="58" text-anchor="middle" font-family="Ubuntu, Inter, Arial, sans-serif" font-size="36" font-weight="600" fill="#1d1d1f">${esc(CAPTIONS[scene][0])}</text>
  <text x="${W / 2}" y="98" text-anchor="middle" font-family="Ubuntu, Inter, Arial, sans-serif" font-size="24" fill="#6e6e73">${esc(CAPTIONS[scene][1])}</text></svg>`);
const cursorSvg = (pressed) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 20 24">
  <path d="M2 1.5v17.2l4.3-4.1 2.8 6.6 2.9-1.2-2.8-6.5h6z" fill="#111" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" transform="${pressed ? "translate(10 12) scale(.88) translate(-10 -12)" : ""}"/></svg>`);
const BG = await sharp(backdrop("light", W, H)).png().toBuffer();
const POP_W = Math.round(512 * SCALE), POP_H = Math.round(456 * SCALE);
const POP_X = Math.round((W - POP_W) / 2), POP_Y = 190;

let n = 0;
async function frame(layers) {
  await sharp(BG).composite(layers).png({ compressionLevel: 1 }).toFile(path.join(FRAMES, `f${String(n++).padStart(5, "0")}.png`));
}
const popup = async (file, opacity = 1) => {
  let img = sharp(path.join(RAW, "keys", file)).resize(POP_W, POP_H);
  if (opacity < 1) img = img.ensureAlpha().linear([1, 1, 1, opacity], [0, 0, 0, 0]);
  return img.png().toBuffer();
};
const cursorAt = ([x, y], pressed) => ({ input: cursorSvg(pressed), left: Math.round(POP_X + x * SCALE - 4), top: Math.round(POP_Y + y * SCALE - 2) });
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

for (const k of frames) {
  const total = Math.round((k.ms / 1000) * FPS);
  if (k.result) {
    // show the produced image
    const res = await sharp(k.result).resize({ width: 1000, height: 440, fit: "inside" }).toBuffer();
    const m = await sharp(res).metadata();
    const card = await sharp({ create: { width: m.width + 24, height: m.height + 24, channels: 4, background: "#ffffff" } })
      .composite([{ input: res, left: 12, top: 12 }]).png().toBuffer();
    const kb = Math.round(fs.statSync(k.result).size / 1024);
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="40"><text x="${W / 2}" y="28" text-anchor="middle" font-family="Ubuntu, Inter, Arial, sans-serif" font-size="22" fill="#1d1d1f">${esc(path.basename(k.result))} · ${kb} KB</text></svg>`);
    for (let i = 0; i < total; i++)
      await frame([{ input: caption(2), left: 0, top: 30 }, { input: card, left: Math.round((W - m.width - 24) / 2), top: 170 }, { input: label, left: 0, top: 170 + m.height + 40 }]);
    continue;
  }
  const full = await popup(k.file);
  for (let i = 0; i < total; i++) {
    const t = i / Math.max(1, total - 1);
    let layers = [{ input: caption(k.scene), left: 0, top: 30 }];
    if (k.appear && i < 8) layers.push({ input: await popup(k.file, (i + 1) / 8), left: POP_X, top: POP_Y });
    else layers.push({ input: full, left: POP_X, top: POP_Y });
    // cursor: glide from the previous spot during the first 60% of a move frame
    let pos = k.cursor;
    if (k.moveFrom) { const p = ease(Math.min(1, t / 0.6)); pos = [k.moveFrom[0] + (k.cursor[0] - k.moveFrom[0]) * p, k.moveFrom[1] + (k.cursor[1] - k.moveFrom[1]) * p]; }
    if (!(k.appear && i < 8)) layers.push(cursorAt(pos, k.press && i < 4));
    await frame(layers);
  }
}
console.log(`${n} frames rendered`);

// 4. encode
const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
ff(["-framerate", String(FPS), "-i", path.join(FRAMES, "f%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(MEDIA, "demo.mp4")]);
ff(["-framerate", String(FPS), "-i", path.join(FRAMES, "f%05d.png"), "-vf", "fps=15,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", path.join(MEDIA, "demo.gif")]);
// the produced image itself, for the README
const result = frames.find((f) => f.result)?.result;
if (result) fs.copyFileSync(result, path.join(MEDIA, "result-side-by-side.jpg"));
fs.rmSync(TMP, { recursive: true, force: true });
console.log("media written to", MEDIA);
