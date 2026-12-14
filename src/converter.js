// fileflip conversion engine — pure Node, no Electron, so it can be tested on its own.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import * as mupdf from "mupdf";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { Document, Packer, Paragraph, ImageRun, PageBreak } from "docx";
import { kindOf } from "./kinds.js";

const run = promisify(execFile);

export { kindOf };

const RENDER_DPI = 150; // sharp enough for forms, small enough to compress well
const GAP = 24;         // px between pages when combining into one image

// ---------- helpers ----------

/** A path for the output next to the first input that never overwrites anything. */
export function outputPath(files, ext) {
  const first = files[0];
  const dir = path.dirname(first);
  let base = path.basename(first, path.extname(first));
  if (files.length > 1) base += "-combined";
  let candidate = path.join(dir, `${base}${ext}`);
  for (let i = 1; fs.existsSync(candidate); i++) candidate = path.join(dir, `${base} (${i})${ext}`);
  return candidate;
}

/** Natural sort so "page2" comes before "page10" — used when the caller gives no order. */
export const naturalSort = (files) =>
  [...files].sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true, sensitivity: "base" }));

const MAX_SIDE = 2480; // A4 at 300 dpi: plenty for print, keeps phone photos from bloating PDFs/DOCX

/** A photo normalised for embedding: upright, white background, capped size, JPEG. */
const pageJpeg = (input) =>
  sharp(input).rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();

function findLibreOffice() {
  const candidates = process.platform === "win32"
    ? [
        path.join(process.env.ProgramFiles || "C:\\Program Files", "LibreOffice", "program", "soffice.exe"),
        path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "LibreOffice", "program", "soffice.exe"),
      ]
    : ["/usr/bin/soffice", "/usr/bin/libreoffice", "/usr/local/bin/soffice", "/snap/bin/libreoffice", "/var/lib/flatpak/exports/bin/org.libreoffice.LibreOffice", "/Applications/LibreOffice.app/Contents/MacOS/soffice"];
  return candidates.find((c) => fs.existsSync(c)) || null;
}

/** A scratch folder LibreOffice can read — the snap build cannot see /tmp or hidden folders. */
function scratchDir(soffice) {
  const root = soffice && soffice.startsWith("/snap/")
    ? path.join(os.homedir(), "snap", "libreoffice", "common", "fileflip-tmp")
    : path.join(os.tmpdir(), "fileflip");
  fs.mkdirSync(root, { recursive: true });
  return { job: fs.mkdtempSync(path.join(root, "job-")), profile: path.join(root, "profile") };
}

/** Run LibreOffice headless; returns the converted file's bytes. */
async function libreOffice(file, targetExt, { pdfImport = false } = {}) {
  const soffice = findLibreOffice();
  if (!soffice) throw new Error("LibreOffice is needed for this conversion. Install it from libreoffice.org and try again.");
  // Own profile so it works even while the user has LibreOffice open; kept between runs so it starts faster.
  const { job: dir, profile } = scratchDir(soffice);
  try {
    const src = path.join(dir, "input" + path.extname(file).toLowerCase());
    fs.copyFileSync(file, src);
    const args = ["--headless", "--norestore", "-env:UserInstallation=" + pathToFileURL(profile).href];
    if (pdfImport) args.push("--infilter=writer_pdf_import");
    args.push("--convert-to", targetExt, "--outdir", dir, src);
    await run(soffice, args, { timeout: 120_000 });
    const out = path.join(dir, "input." + targetExt);
    if (!fs.existsSync(out)) throw new Error("LibreOffice could not convert " + path.basename(file));
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Render every page of a PDF to PNG buffers. */
function renderPdf(bytes) {
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  const scale = RENDER_DPI / 72;
  const pages = [];
  for (let i = 0; i < doc.countPages(); i++) {
    const pix = doc.loadPage(i).toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
    pages.push(Buffer.from(pix.asPNG()));
  }
  return pages;
}

/** Turn any supported file into a list of page images (PNG buffers). */
async function toPageImages(file) {
  const kind = kindOf(file);
  if (kind === "image") return [await sharp(fs.readFileSync(file)).rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).png().toBuffer()];
  if (kind === "pdf") return renderPdf(fs.readFileSync(file));
  if (kind === "office") return renderPdf(await libreOffice(file, "pdf"));
  throw new Error(`Unsupported file: ${path.basename(file)}`);
}

/** Lay pages out: 1 page as-is, 2 pages side by side, 3+ in a 2-column grid. */
async function combine(pages) {
  if (pages.length === 1) return pages[0];
  const metas = await Promise.all(pages.map((p) => sharp(p).metadata()));
  const targetH = Math.min(...metas.map((m) => m.height)); // same height so pages line up
  const scaled = await Promise.all(
    pages.map(async (p, i) => {
      const w = Math.round((metas[i].width * targetH) / metas[i].height);
      return { buf: await sharp(p).resize({ height: targetH }).png().toBuffer(), w, h: targetH };
    })
  );
  const cols = 2;
  const colW = [0, 1].map((c) => Math.max(0, ...scaled.filter((_, i) => i % cols === c).map((s) => s.w)));
  const rows = Math.ceil(scaled.length / cols);
  const width = colW[0] + GAP + colW[1] + GAP * 2;
  const height = rows * targetH + (rows - 1) * GAP + GAP * 2;
  const composites = scaled.map((s, i) => ({
    input: s.buf,
    left: GAP + (i % cols === 1 ? colW[0] + GAP : 0),
    top: GAP + Math.floor(i / cols) * (targetH + GAP),
  }));
  return sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).composite(composites).png().toBuffer();
}

/** Compress to JPEG under maxKB: lower quality first, then shrink dimensions. */
async function fitUnder(png, maxKB) {
  const limit = maxKB * 1024;
  let width = (await sharp(png).metadata()).width;
  for (let attempt = 0; attempt < 12; attempt++) {
    for (const quality of [90, 80, 70, 60, 50]) {
      const out = await sharp(png).resize({ width }).jpeg({ quality, mozjpeg: true }).toBuffer();
      if (out.length <= limit) return out;
    }
    width = Math.round(width * 0.8);
  }
  throw new Error(`Could not get the image under ${maxKB} KB.`);
}

// ---------- public conversions ----------

export async function toImage(files, { maxKB = 0 } = {}) {
  const pages = [];
  for (const f of files) pages.push(...(await toPageImages(f)));
  const png = await combine(pages);
  if (maxKB > 0) {
    const out = outputPath(files, ".jpg");
    fs.writeFileSync(out, await fitUnder(png, maxKB));
    return out;
  }
  const out = outputPath(files, ".png");
  fs.writeFileSync(out, png);
  return out;
}

export async function toPdf(files) {
  if (files.length === 1 && kindOf(files[0]) === "pdf") throw new Error("This file is already a PDF.");
  const merged = await PDFDocument.create();
  for (const f of files) {
    const kind = kindOf(f);
    if (kind === "image") {
      const jpg = await pageJpeg(fs.readFileSync(f));
      const img = await merged.embedJpg(jpg);
      merged.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else {
      const bytes = kind === "pdf" ? fs.readFileSync(f) : await libreOffice(f, "pdf");
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      (await merged.copyPages(src, src.getPageIndices())).forEach((p) => merged.addPage(p));
    }
  }
  const out = outputPath(files, ".pdf");
  fs.writeFileSync(out, await merged.save());
  return out;
}

export async function toDocx(files) {
  // A single PDF / office file: let LibreOffice produce an editable document.
  if (files.length === 1 && kindOf(files[0]) !== "image") {
    const kind = kindOf(files[0]);
    if (path.extname(files[0]).toLowerCase() === ".docx") throw new Error("This file is already a DOCX.");
    if (findLibreOffice()) {
      const bytes = await libreOffice(files[0], "docx", { pdfImport: kind === "pdf" });
      const out = outputPath(files, ".docx");
      fs.writeFileSync(out, bytes);
      return out;
    }
  }
  // Otherwise: one page per image / rendered page, fitted to A4 with margins.
  const maxW = 600, maxH = 860; // px at 96 dpi inside A4 margins
  const children = [];
  let first = true;
  for (const f of files) {
    for (const png of await toPageImages(f)) {
      const jpg = await pageJpeg(png);
      const { width, height } = await sharp(jpg).metadata();
      const s = Math.min(maxW / width, maxH / height, 1);
      if (!first) children.push(new Paragraph({ children: [new PageBreak()] }));
      children.push(new Paragraph({ children: [new ImageRun({ type: "jpg", data: jpg, transformation: { width: Math.round(width * s), height: Math.round(height * s) } })] }));
      first = false;
    }
  }
  const doc = new Document({ sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }] });
  const out = outputPath(files, ".docx");
  fs.writeFileSync(out, await Packer.toBuffer(doc));
  return out;
}

/** A small preview of a result for the back of the card: JPEG data URL, or null (e.g. DOCX). */
export async function thumbnail(file, side = 360) {
  const kind = kindOf(file);
  let src;
  if (kind === "image") src = fs.readFileSync(file);
  else if (kind === "pdf") {
    const doc = mupdf.Document.openDocument(fs.readFileSync(file), "application/pdf");
    const page = doc.loadPage(0);
    const [x0, y0, x1, y1] = page.getBounds();
    const scale = (side * 1.5) / Math.max(x1 - x0, y1 - y0);
    src = Buffer.from(page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true).asPNG());
  } else return null;
  const jpg = await sharp(src).rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer();
  return "data:image/jpeg;base64," + jpg.toString("base64");
}

/** Files are used in the order given — the popup lets the user reorder them. */
export async function convert(target, inputFiles, opts = {}) {
  const files = inputFiles.map((f) => path.resolve(f));
  const bad = files.filter((f) => !kindOf(f));
  if (bad.length) throw new Error(`Can't convert ${path.basename(bad[0])} (unsupported type).`);
  if (target === "pdf") return toPdf(files);
  if (target === "docx") return toDocx(files);
  if (target === "img") return toImage(files, opts);
  throw new Error("Unknown target " + target);
}
