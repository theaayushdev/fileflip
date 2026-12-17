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
    for (const maxKB of [0, 47]) {
      const out = await convert("img", [file], { format, maxKB });
      assert.equal(path.extname(out), "." + format);
      assert.equal((await sharp(fs.readFileSync(out)).metadata()).format, format === "jpg" ? "jpeg" : format);
      if (maxKB) assert.ok(fs.statSync(out).size <= maxKB * 1000);
    }
  }
  await assert.rejects(convert("img", [file], { format: "../png" }), /Unsupported image format/);
});
