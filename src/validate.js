import fs from "node:fs";
import path from "node:path";
import { kindOf } from "./kinds.js";

export const MAX_FILES = 100;
const MiB = 1024 * 1024;
const archiveTypes = {
  docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml",
  odt: "content.xml", ods: "content.xml", odp: "content.xml",
};

async function validateArchive(file, ext) {
  const { openPromise } = await import("yauzl");
  const zip = await openPromise(file);
  let size = 0, count = 0, document = false, manifest = false;
  try {
    for await (const entry of zip.eachEntry()) {
      size += entry.uncompressedSize;
      if (++count > 10000 || size > 256 * MiB || entry.isEncrypted()) {
        throw new Error("Office archive is encrypted or too large.");
      }
      if (/vbaProject\.bin$|^Basic\//i.test(entry.fileName)) throw new Error("Macros are not supported.");
      if (entry.fileName === archiveTypes[ext]) document = true;
      if (entry.fileName === (ext.startsWith("o") ? "mimetype" : "[Content_Types].xml")) manifest = true;
    }
  } finally { zip.close(); }
  return document && manifest;
}

function matches(header, ext) {
  const hex = bytes => header.subarray(0, bytes.length / 2).toString("hex") === bytes;
  const text = header.toString("latin1");
  switch (ext) {
    case "pdf": return /%PDF-\d\.\d/.test(text);
    case "png": return hex("89504e470d0a1a0a");
    case "jpg": case "jpeg": return hex("ffd8ff");
    case "webp": return text.startsWith("RIFF") && text.slice(8, 12) === "WEBP";
    case "bmp": return text.startsWith("BM");
    case "gif": return /^GIF8[79]a/.test(text);
    case "tif": case "tiff": return hex("49492a00") || hex("4d4d002a");
    case "avif": case "heif": case "heic":
      return text.slice(4, 8) === "ftyp" && /(avif|avis|hei[cfms]|mif1|msf1)/.test(text.slice(8, 64));
    case "doc": case "xls": case "ppt": return hex("d0cf11e0a1b11ae1");
    case "rtf": return text.startsWith("{\\rtf");
    case "txt": return hex("fffe") || hex("feff") || (!header.includes(0) && !text.startsWith("MZ"));
    default: return false;
  }
}

// Cheap checks before decoding. A matching header does not establish that a file is safe.
export async function validateInputs(files) {
  if (!files.length || files.length > MAX_FILES) throw new Error("Select between 1 and 100 files.");
  let total = 0;
  for (const file of files) {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || !stat.size || !kindOf(file)) throw new Error("Select nonempty, supported files.");
    total += stat.size;
    if (total > 128 * MiB) throw new Error("Inputs exceed 128 MB. Try fewer files.");
    const ext = path.extname(file).slice(1).toLowerCase();
    const header = Buffer.alloc(Math.min(stat.size, 1024));
    const fd = fs.openSync(file, "r");
    try { fs.readSync(fd, header, 0, header.length, 0); }
    finally { fs.closeSync(fd); }
    const valid = Object.hasOwn(archiveTypes, ext) ? await validateArchive(file, ext) : matches(header, ext);
    if (!valid) throw new Error("File contents do not match ." + ext);
  }
}
