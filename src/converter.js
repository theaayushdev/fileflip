// fileflip conversion engine — pure Node, no Electron, so it can be tested on its own.
import fs from "node:fs";
import { makeScratch, removeScratch, sweepScratch } from "./scratch.js";
import { validateInputs } from "./validate.js";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { IMAGE_FORMATS, kindOf } from "./kinds.js";

const run = promisify(execFile);

export { kindOf };

const RENDER_DPI = 150; // sharp enough for forms, small enough to compress well
const GAP = 24;         // px between pages when combining into one image

// ---------- helpers ----------

/** A path for the output next to the first input that never overwrites anything. */
export function outputPath(files, ext, outputDir) {
  const first = files[0];
  const dir = outputDir ?? path.dirname(first);
  let base = path.basename(first, path.extname(first));
  if (files.length > 1) base += "-combined";
  let candidate = path.join(dir, `${base}${ext}`);
  for (let i = 1; fs.lstatSync(candidate, { throwIfNoEntry: false }); i++) candidate = path.join(dir, `${base} (${i})${ext}`);
  return candidate;
}

// Reserve the output only once encoding succeeds, including concurrent CLI jobs.
function save(files, ext, bytes, outputDir) {
  for (;;) {
    const out = outputPath(files, ext, outputDir);
    try {
      fs.writeFileSync(out, bytes, { flag: "wx" }); // normal permissions, like any saved file
      return out;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}

/** Natural sort so "page2" comes before "page10" — used when the caller gives no order. */
export const naturalSort = (files) =>
  [...files].sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true, sensitivity: "base" }));

const MAX_SIDE = 2480; // A4 at 300 dpi: plenty for print, keeps phone photos from bloating PDFs/DOCX

/** A photo normalised for embedding: upright, white background, capped size, JPEG. */
const pageJpeg = (input) =>
  sharp(input, { limitInputPixels: 80000000 }).rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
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

/** Run LibreOffice headless; returns the converted file's bytes. */
async function libreOffice(file, targetExt, { pdfImport = false } = {}) {
  const soffice = findLibreOffice();
  if (!soffice) throw new Error("LibreOffice is needed for this conversion. Install it from libreoffice.org and try again.");
  const dir = makeScratch(soffice.startsWith("/snap/"));
  const profile = path.join(dir, "profile");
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
    removeScratch(dir);
  }
}

/** Render every page of a PDF to PNG buffers. */
async function renderPdf(bytes, budget) {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  try {
    if (doc.needsPassword()) throw new Error("Unlock the PDF before converting.");
    const scale = RENDER_DPI / 72;
    if (!doc.countPages() || doc.countPages() > 100) throw new Error("Use a PDF with 1–100 pages.");
    const pages = [];
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      try {
        const [x0,y0,x1,y1] = page.getBounds();
        const w = Math.ceil((x1 - x0) * scale), h = Math.ceil((y1 - y0) * scale);
        budget.remaining -= w * h;
        if (!(w > 0 && h > 0 && w <= 16000 && h <= 16000 && budget.remaining >= 0)) {
          throw new Error("Too many pixels. Split the document first.");
        }
        const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
        try { pages.push(Buffer.from(pix.asPNG())); }
        finally { pix.destroy(); }
      } finally { page.destroy(); }
    }
    return pages;
  } finally { doc.destroy(); }
}

/** Turn any supported file into a list of page images (PNG buffers). */
async function toPageImages(file, budget) {
  const kind = kindOf(file);
  if (kind === "image") {
    const { data, info } = await sharp(file, { limitInputPixels: 80000000 }).rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).png().toBuffer({ resolveWithObject: true });
    budget.remaining -= info.width * info.height;
    if (budget.remaining < 0) throw new Error("Too many pixels. Try fewer files.");
    return [data];
  }
  if (kind === "pdf") return renderPdf(fs.readFileSync(file), budget);
  if (kind === "office") return renderPdf(await libreOffice(file, "pdf"), budget);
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
  if (width * height > 90000000 || width > 65000 || height > 65000) {
    throw new Error("Combined image too large. Try fewer files.");
  }
  const composites = scaled.map((s, i) => ({
    input: s.buf,
    left: GAP + (i % cols === 1 ? colW[0] + GAP : 0),
    top: GAP + Math.floor(i / cols) * (targetH + GAP),
  }));
  return sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).composite(composites).png().toBuffer();
}

// Keep the chosen encoding even when meeting a size limit requires resizing.
async function encodeImage(png, format, maxKB) {
  if (format === "png" && (!maxKB || png.length <= maxKB * 1000)) return png;
  const qualities = format === "png" ? [null] : [90, 80, 70, 60, 50];
  let width = (await sharp(png).metadata()).width;
  for (let attempt = 0; attempt < 12; attempt++) {
    for (const quality of qualities) {
      const image = sharp(png).resize({ width });
      if (format === "png") image.png({ compressionLevel: 9 });
      else if (format === "webp") image.webp({ quality });
      else image.jpeg({ quality, mozjpeg: true });
      const out = await image.toBuffer();
      if (!maxKB || out.length <= maxKB * 1000) return out;
    }
    if (width === 1) break;
    width = Math.max(1, Math.floor(width * 0.8));
  }
  throw new Error(`Could not get the image under ${maxKB} KB.`);
}

// ---------- public conversions ----------

export async function toImage(files, { maxKB = 0, format = maxKB ? "jpg" : "png", outputDir } = {}) {
  if (!IMAGE_FORMATS.includes(format)) throw new Error("Unsupported image format.");
  if (!Number.isSafeInteger(maxKB) || maxKB < 0) throw new Error("Enter a whole number of KB.");
  const budget = { remaining: 80000000 };
  const pages = [];
  for (const f of files) pages.push(...(await toPageImages(f, budget)));
  const png = await combine(pages);
  return save(files, "." + format, await encodeImage(png, format, maxKB), outputDir);
}

async function compressPdf(files, outputDir) {
  const mupdf = await import("mupdf");
  const bytes = fs.readFileSync(files[0]);
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  try {
    if (doc.needsPassword() || !doc.asPDF()?.getTrailer().get("Encrypt").isNull()) {
      throw new Error("Unlock the PDF before compressing.");
    }
    if (!doc.countPages()) throw new Error("The PDF has no pages.");
    // Deduplicate resources and compress streams without rasterizing text.
    if (doc.countPages() > 1000) throw new Error("Too many PDF pages.");
    const buffer = doc.saveToBuffer("garbage=4,compress,compress-fonts,compress-images,objstms");
    try {
      const data = buffer.asUint8Array();
      if (data.length >= bytes.length) throw new Error("PDF already optimized. No copy saved.");
      return save(files, ".pdf", data, outputDir);
    } finally { buffer.destroy(); }
  } finally { doc.destroy(); }
}

export async function toPdf(files, { outputDir } = {}) {
  if (files.length === 1 && kindOf(files[0]) === "pdf") return compressPdf(files, outputDir);
  const { PDFDocument } = await import("pdf-lib");
  const merged = await PDFDocument.create();
  for (const f of files) {
    const kind = kindOf(f);
    if (kind === "image") {
      const jpg = await pageJpeg(fs.readFileSync(f));
      const img = await merged.embedJpg(jpg);
      merged.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else {
      const bytes = kind === "pdf" ? fs.readFileSync(f) : await libreOffice(f, "pdf");
      const src = await PDFDocument.load(bytes);
      if (src.getPageCount() + merged.getPageCount() > 1000) throw new Error("Too many PDF pages.");
      (await merged.copyPages(src, src.getPageIndices())).forEach((p) => merged.addPage(p));
    }
  }
  return save(files, ".pdf", await merged.save(), outputDir);
}

export async function toDocx(files, { outputDir } = {}) {
  // A single PDF / office file: let LibreOffice produce an editable document.
  if (files.length === 1 && kindOf(files[0]) !== "image") {
    const kind = kindOf(files[0]);
    if (path.extname(files[0]).toLowerCase() === ".docx") throw new Error("This file is already a DOCX.");
    if (findLibreOffice()) {
      const bytes = await libreOffice(files[0], "docx", { pdfImport: kind === "pdf" });
      return save(files, ".docx", bytes, outputDir);
    }
  }
  // Otherwise: one page per image / rendered page, fitted to A4 with margins.
  const { Document, Packer, Paragraph, ImageRun, PageBreak } = await import("docx");
  const maxW = 600, maxH = 860; // px at 96 dpi inside A4 margins
  const budget = { remaining: 80000000 };
  const children = [];
  let first = true;
  for (const f of files) {
    for (const png of await toPageImages(f, budget)) {
      const jpg = await pageJpeg(png);
      const { width, height } = await sharp(jpg).metadata();
      const s = Math.min(maxW / width, maxH / height, 1);
      if (!first) children.push(new Paragraph({ children: [new PageBreak()] }));
      children.push(new Paragraph({ children: [new ImageRun({ type: "jpg", data: jpg, transformation: { width: Math.round(width * s), height: Math.round(height * s) } })] }));
      first = false;
    }
  }
  const doc = new Document({ sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }] });
  return save(files, ".docx", await Packer.toBuffer(doc), outputDir);
}

/** A small preview of a result for the back of the card: JPEG data URL, or null (e.g. DOCX). */
export async function thumbnail(file, side = 360) {
  const kind = kindOf(file);
  let src;
  if (kind === "image") src = fs.readFileSync(file);
  else if (kind === "pdf") {
    const mupdf = await import("mupdf");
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
  if (!inputFiles.length) throw new Error("Select a file first.");
  const files = inputFiles.map((f) => path.resolve(f));
  const bad = files.filter((f) => !kindOf(f));
  if (bad.length) throw new Error(`Can't convert ${path.basename(bad[0])} (unsupported type).`);
  sweepScratch();
  await validateInputs(files);
  if (opts.maxKB && target !== "img") throw new Error("--max applies to images only.");
  if (target === "pdf") return toPdf(files, opts);
  if (target === "docx") return toDocx(files, opts);
  if (target === "img") return toImage(files, opts);
  throw new Error("Unknown target " + target);
}
