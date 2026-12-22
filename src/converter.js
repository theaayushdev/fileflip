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
import { FINE_JPEG, isLossless, pageImage, readImage, sameFormat } from "./images.js";

const run = promisify(execFile);

export { kindOf };

const RENDER_DPI = 300;     // print quality
const MIN_RENDER_DPI = 150; // long documents may drop to this to fit in memory, never lower
const MAX_WEBP_SIDE = 16383; // limit of the WebP format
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

function findLibreOffice() {
  const candidates = process.platform === "win32"
    ? [
        path.join(process.env.ProgramFiles || "C:\\Program Files", "LibreOffice", "program", "soffice.exe"),
        path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "LibreOffice", "program", "soffice.exe"),
      ]
    : ["/usr/bin/soffice", "/usr/bin/libreoffice", "/usr/local/bin/soffice", "/snap/bin/libreoffice", "/var/lib/flatpak/exports/bin/org.libreoffice.LibreOffice", "/Applications/LibreOffice.app/Contents/MacOS/soffice"];
  return candidates.find((c) => fs.existsSync(c)) || null;
}

/** LibreOffice recompresses and shrinks pictures in PDFs unless told not to. */
function pdfExport(file) {
  const ext = path.extname(file).toLowerCase();
  const app = /^\.(xlsx?|ods)$/.test(ext) ? "calc" : /^\.(pptx?|odp)$/.test(ext) ? "impress" : "writer";
  return `pdf:${app}_pdf_Export:` + JSON.stringify({
    UseLosslessCompression: { type: "boolean", value: "true" },
    ReduceImageResolution: { type: "boolean", value: "false" },
  });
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
    args.push("--convert-to", targetExt === "pdf" ? pdfExport(file) : targetExt, "--outdir", dir, src);
    await run(soffice, args, { timeout: 120_000 });
    const out = path.join(dir, "input." + targetExt);
    if (!fs.existsSync(out)) throw new Error("LibreOffice could not convert " + path.basename(file));
    return fs.readFileSync(out);
  } finally {
    removeScratch(dir);
  }
}

/** Render every page of a PDF to PNG buffers, using about `share` pixels of the budget if that is sharp enough. */
async function renderPdf(bytes, budget, share = budget.remaining) {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  try {
    if (doc.needsPassword()) throw new Error("Unlock the PDF before converting.");
    const count = doc.countPages();
    if (!count || count > 100) throw new Error("Use a PDF with 1–100 pages.");
    let area = 0, longest = 0;
    for (let i = 0; i < count; i++) {
      const page = doc.loadPage(i);
      try {
        const [x0, y0, x1, y1] = page.getBounds();
        area += (x1 - x0) * (y1 - y0);
        longest = Math.max(longest, x1 - x0, y1 - y0);
      } finally { page.destroy(); }
    }
    const lowest = MIN_RENDER_DPI / 72;
    const scale = Math.min(RENDER_DPI / 72, 15900 / longest, Math.max(lowest, 0.99 * Math.sqrt(share / area)));
    if (!(scale >= lowest) || area * scale * scale > budget.remaining) {
      throw new Error("Too many pixels. Split the document first.");
    }
    const pages = [];
    for (let i = 0; i < count; i++) {
      const page = doc.loadPage(i);
      try {
        const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
        budget.remaining -= pix.getWidth() * pix.getHeight();
        try { pages.push(Buffer.from(pix.asPNG())); }
        finally { pix.destroy(); }
      } finally { page.destroy(); }
    }
    return pages;
  } finally { doc.destroy(); }
}

/** Turn any supported file into a list of page images (PNG buffers). `left`: files still to read, this one included. */
async function toPageImages(file, budget, left = 1) {
  const kind = kindOf(file);
  const share = budget.remaining / left;
  if (kind === "image") {
    // Full size, unless so many photos are combined that they would not fit in memory.
    const png = await readImage(file, Math.max(share, 4600000));
    const { width, height } = await sharp(png).metadata();
    budget.remaining -= width * height;
    if (budget.remaining < 0) throw new Error("Too many pixels. Try fewer files.");
    return [png];
  }
  if (kind === "pdf") return renderPdf(fs.readFileSync(file), budget, share);
  if (kind === "office") return renderPdf(await libreOffice(file, "pdf"), budget, share);
  throw new Error(`Unsupported file: ${path.basename(file)}`);
}

/** Lay pages out: 1 page as-is, 2 pages side by side, 3+ in a 2-column grid. */
async function combine(pages, maxSide) {
  if (pages.length === 1) return pages[0];
  const metas = await Promise.all(pages.map((p) => sharp(p).metadata()));
  const cols = 2, rows = Math.ceil(pages.length / cols);
  const layout = (rowH) => {
    const widths = metas.map((m) => Math.max(1, Math.round((m.width * rowH) / m.height)));
    const colW = [0, 1].map((c) => Math.max(0, ...widths.filter((_, i) => i % cols === c)));
    return { rowH, widths, colW, width: colW[0] + colW[1] + GAP * 3, height: rows * rowH + (rows + 1) * GAP };
  };
  // Same height so pages line up. The tallest page sets it, so none loses detail unless the sheet gets too big.
  let sheet = layout(Math.max(...metas.map((m) => m.height)));
  const fit = Math.min(1, Math.sqrt(85000000 / (sheet.width * sheet.height)), maxSide / sheet.width, maxSide / sheet.height);
  if (fit < 1) sheet = layout(Math.max(1, Math.floor(sheet.rowH * fit * 0.99)));
  const { rowH, widths, colW, width, height } = sheet;
  if (width * height > 90000000 || width > maxSide || height > maxSide) {
    throw new Error("Combined image too large. Try fewer files.");
  }
  const composites = [];
  for (const [i, page] of pages.entries()) {
    composites.push({
      input: await sharp(page).resize({ width: widths[i], height: rowH, fit: "fill" }).png({ compressionLevel: 1 }).toBuffer(),
      left: GAP + (i % cols === 1 ? colW[0] + GAP : 0),
      top: GAP + Math.floor(i / cols) * (rowH + GAP),
    });
  }
  return sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).composite(composites).png().toBuffer();
}

const readable = (bytes) => bytes < 1e6 ? Math.ceil(bytes / 1000) + " KB" : (bytes / 1e6).toFixed(1) + " MB";

/** Encode at full size. Only a size limit the user chose may lower the quality, and only as far as it must. */
async function encodeImage(png, format, maxKB, lossless) {
  const limit = maxKB ? maxKB * 1000 : Infinity;
  if (format === "png") {
    if (png.length <= limit) return png;
    const smaller = await sharp(png).keepIccProfile().png({ compressionLevel: 9 }).toBuffer();
    if (smaller.length <= limit) return smaller;
    // PNG can only get smaller by throwing pixels away, which ruins photos.
    throw new Error(`Full-quality PNG needs ${readable(smaller.length)}. Use .webp or .jpg, or size Off.`);
  }
  const full = await sharp(png).metadata();
  if (format === "webp" && Math.max(full.width, full.height) > MAX_WEBP_SIDE) throw new Error("Too large for .webp. Use .jpg or .png.");
  const encode = (width, quality) => {
    const image = sharp(png).keepIccProfile();
    if (width < full.width) image.resize({ width });
    if (format === "webp") return image.webp(quality ? { quality, smartSubsample: true } : { lossless: true }).toBuffer();
    return image.flatten({ background: "#ffffff" })
      .jpeg({ ...FINE_JPEG, quality, ...(quality < 90 && { chromaSubsampling: "4:2:0" }) }).toBuffer();
  };
  if (format === "webp" && lossless) {
    const out = await encode(full.width);
    if (out.length <= limit) return out;
  }
  const best = await encode(full.width, 95);
  if (best.length <= limit) return best;
  // Keep as many pixels as fit at a decent quality, then use up the rest of the limit on quality.
  let width = full.width;
  for (let attempt = 0; attempt < 20; attempt++) {
    let out = await encode(width, 60);
    if (out.length <= limit) {
      for (let low = 61, high = 94; low <= high;) {
        const quality = (low + high) >> 1;
        const next = await encode(width, quality);
        if (next.length <= limit) { out = next; low = quality + 1; }
        else high = quality - 1;
      }
      return out;
    }
    if (width === 1) break;
    width = Math.max(1, Math.floor(width * Math.min(0.95, Math.max(0.3, Math.sqrt(limit / out.length)))));
  }
  throw new Error(`Could not get the image under ${maxKB} KB.`);
}

// ---------- public conversions ----------

export async function toImage(files, { maxKB = 0, format = maxKB ? "jpg" : "png", outputDir } = {}) {
  if (!IMAGE_FORMATS.includes(format)) throw new Error("Unsupported image format.");
  if (!Number.isSafeInteger(maxKB) || maxKB < 0) throw new Error("Enter a whole number of KB.");
  const single = files.length === 1 && kindOf(files[0]) === "image";
  if (single) {
    const original = await sameFormat(files[0], format);
    if (original && (!maxKB || original.length <= maxKB * 1000)) return save(files, "." + format, original, outputDir);
  }
  const budget = { remaining: 80000000 };
  const pages = [];
  for (const [i, f] of files.entries()) pages.push(...(await toPageImages(f, budget, files.length - i)));
  const png = await combine(pages, format === "webp" ? MAX_WEBP_SIDE : 65000);
  const lossless = single && await isLossless(files[0]);
  return save(files, "." + format, await encodeImage(png, format, maxKB, lossless), outputDir);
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
      const { type, data, width, height } = await pageImage(f);
      const img = type === "png" ? await merged.embedPng(data) : await merged.embedJpg(data);
      // Every pixel is kept; the page is about A4 long, or 300 dpi for bigger photos.
      const long = Math.max(width, height), s = Math.min(1, Math.max(842, long * 0.24) / long);
      merged.addPage([width * s, height * s]).drawImage(img, { x: 0, y: 0, width: width * s, height: height * s });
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
  for (const [i, f] of files.entries()) {
    const images = kindOf(f) === "image" ? [await pageImage(f)] : await toPageImages(f, budget, files.length - i);
    for (const image of images) {
      const { type, data, width, height } = Buffer.isBuffer(image) ? await pageImage(image) : image;
      const s = Math.min(maxW / width, maxH / height, 1);
      if (!first) children.push(new Paragraph({ children: [new PageBreak()] }));
      children.push(new Paragraph({ children: [new ImageRun({ type, data, transformation: { width: Math.round(width * s), height: Math.round(height * s) } })] }));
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
