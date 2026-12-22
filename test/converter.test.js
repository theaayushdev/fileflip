import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import * as mupdf from "mupdf";
import sharp from "sharp";
import { convert } from "../src/converter.js";

function fixture(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fileflip-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, name);
  fs.copyFileSync(new URL("../docs/samples/" + name, import.meta.url), file);
  return file;
}

test("a custom image limit works for decimal KB upload forms", async t => {
  const file = fixture(t, "id-card.pdf");
  const out = await convert("img", [file], { maxKB: 47 });
  assert.equal(path.extname(out), ".jpg");
  assert.ok(fs.statSync(out).size <= 47000);
});

test("concurrent exports never overwrite an existing file", async t => {
  const file = fixture(t, "id-front.png");
  const original = fs.readFileSync(file);
  const outputs = await Promise.all([convert("img", [file]), convert("img", [file])]);
  assert.equal(new Set([file, ...outputs]).size, 3);
  assert.deepEqual(fs.readFileSync(file), original);
});

test("compressed PDF retains page order, searchable text and original bytes on disk", async t => {
  const file = fixture(t, "id-card.pdf");
  const doc = await PDFDocument.create();
  for (const text of ["Front", "Back"]) doc.addPage().drawText(text);
  const bytes = Buffer.from(await doc.save({ useObjectStreams: false }));
  fs.writeFileSync(file, bytes);
  const out = await convert("pdf", [file]);
  const compressed = fs.readFileSync(out);
  assert.ok(compressed.length < bytes.length);
  assert.deepEqual(fs.readFileSync(file), bytes);
  const pdf = mupdf.Document.openDocument(compressed, "application/pdf");
  assert.equal(pdf.countPages(), 2);
  for (const [i, text] of ["Front", "Back"].entries()) {
    assert.ok(pdf.loadPage(i).search(text).length);
  }
  pdf.destroy();
  await assert.rejects(convert("pdf", [out]), /already optimized/);
  assert.equal(fs.readdirSync(path.dirname(file)).length, 2);
});

test("invalid requests report errors without writing outputs", async t => {
  const file = fixture(t, "id-front.png");
  await assert.rejects(convert("pdf", []), /Select/);
  await assert.rejects(convert("img", [file], {maxKB: -1}), /whole number/);
  await assert.rejects(convert("pdf", [file], {maxKB: 20}), /images only/);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["id-front.png"]);
});

test("image to DOCX creates a Word archive", async t => {
  const file = fixture(t, "id-front.png");
  const out = await convert("docx", [file]);
  assert.equal(fs.readFileSync(out).subarray(0, 2).toString(), "PK");
});

test("image exports match the selected extension and encoding with or without a limit", async t => {
  const file = fixture(t, "id-front.png");
  for (const format of ["jpg", "jpeg", "png", "webp"]) {
    for (const maxKB of format === "png" ? [0] : [0, 47]) {
      const out = await convert("img", [file], { format, maxKB });
      assert.equal(path.extname(out), "." + format);
      assert.equal((await sharp(fs.readFileSync(out)).metadata()).format, format === "jpg" ? "jpeg" : format);
      if (maxKB) assert.ok(fs.statSync(out).size <= maxKB * 1000);
    }
  }
  await assert.rejects(convert("img", [file], { format: "../png" }), /Unsupported image format/);
});

test("unreadable images give a short error without file paths", async t => {
  const file = fixture(t, "id-front.png");
  fs.truncateSync(file, 200);
  for (const target of ["img", "pdf", "docx"]) {
    await assert.rejects(convert(target, [file]), { message: "Can't read this image. It may be damaged." });
  }
});

// Read outputs into memory: on Windows sharp keeps files it opens locked, which blocks the cleanup.
const pixels = async (file) => { const { width, height } = await sharp(fs.readFileSync(file)).metadata(); return [width, height]; };

test("photos keep every pixel in each format", async t => {
  const file = fixture(t, "id-back.jpg");
  await sharp({ create: { width: 3000, height: 4000, channels: 3, background: "#38a" } }).jpeg().toFile(file + ".jpg");
  for (const format of ["jpg", "png", "webp"]) {
    assert.deepEqual(await pixels(await convert("img", [file + ".jpg"], { format })), [3000, 4000]);
  }
});

test("a file already in the chosen format is copied unchanged", async t => {
  const file = fixture(t, "id-back.jpg");
  assert.deepEqual(fs.readFileSync(await convert("img", [file], { format: "jpg" })), fs.readFileSync(file));
});

test("PNG refuses a limit it can only meet by shrinking the picture", async t => {
  const file = fixture(t, "id-front.png");
  await assert.rejects(convert("img", [file], { format: "png", maxKB: 5 }), /Full-quality PNG needs/);
  assert.equal(fs.readdirSync(path.dirname(file)).length, 1);
});

test("transparent PNG to WebP is lossless and keeps transparency", async t => {
  const file = fixture(t, "id-front.png");
  const raw = Buffer.from(Array.from({ length: 64 * 64 * 4 }, (_, i) => i % 4 === 3 ? 128 : (i * 37) % 256));
  await sharp(raw, { raw: { width: 64, height: 64, channels: 4 } }).png().toFile(file + ".png");
  const out = await convert("img", [file + ".png"], { format: "webp" });
  assert.deepEqual(await sharp(fs.readFileSync(out)).raw().toBuffer(), raw);
});

test("JPEGs go into a PDF without being re-encoded", async t => {
  const file = fixture(t, "id-back.jpg");
  const out = await convert("pdf", [file]);
  assert.ok(fs.readFileSync(out).includes(fs.readFileSync(file)));
});

test("a PNG squeezed under a limit keeps its exact colours", async t => {
  const file = fixture(t, "id-front.png");
  const raw = Buffer.from(Array.from({ length: 256 * 256 * 3 }, (_, i) => [i / 3 & 255, i / 768, 90][i % 3]));
  await sharp(raw, { raw: { width: 256, height: 256, channels: 3 } }).png({ compressionLevel: 0 }).toFile(file + ".png");
  const out = await convert("img", [file + ".png"], { format: "png", maxKB: 150 });
  assert.ok(fs.statSync(out).size <= 150000);
  assert.deepEqual(await sharp(fs.readFileSync(out)).raw().toBuffer(), raw);
});
