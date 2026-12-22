// Opens images for conversion. sharp's prebuilt binaries can't decode HEVC, which iPhone HEIC photos use.
import fs from "node:fs";
import zlib from "node:zlib";
import sharp from "sharp";

const MAX_PIXELS = 80000000;

/** Visually identical to the source: full colour detail, almost no compression loss. */
export const FINE_JPEG = { quality: 95, chromaSubsampling: "4:4:4", mozjpeg: true };

/** Add a colour profile to a PNG, so sharp converts wide-gamut photos to sRGB instead of dulling them. */
function tagProfile(png, icc) {
  const body = Buffer.concat([Buffer.from("iCCPicc\0\0", "latin1"), zlib.deflateSync(icc)]);
  const size = Buffer.alloc(4), crc = Buffer.alloc(4);
  size.writeUInt32BE(body.length - 4);
  crc.writeUInt32BE(zlib.crc32(body));
  const afterHeader = 33; // signature + IHDR
  return Buffer.concat([png.subarray(0, afterHeader), size, body, crc, png.subarray(afterHeader)]);
}

/** Whether a HEIC's top-level boxes run past its end. The decoder would leave the missing part blank. */
function isCutShort(bytes) {
  let at = 0;
  while (at + 8 <= bytes.length) {
    let size = bytes.readUInt32BE(at);
    if (size === 0) return false; // this box runs to the end of the file
    if (size === 1) {
      if (at + 16 > bytes.length) return true;
      size = Number(bytes.readBigUInt64BE(at + 8));
    }
    if (size < 8) return true;
    at += size;
  }
  return at > bytes.length;
}

async function decodeHeic(file, icc) {
  const { default: decode } = await import("heic-decode");
  const buffer = fs.readFileSync(file);
  if (isCutShort(buffer)) throw new Error("Incomplete HEIC");
  const images = await decode.all({ buffer });
  try {
    const { width, height } = images[0];
    if (width * height > MAX_PIXELS) throw new Error("Input image exceeds pixel limit");
    const { data } = await images[0].decode(); // already upright
    const png = await sharp(data, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 1 }).toBuffer();
    return icc ? tagProfile(png, icc) : png;
  } finally { images.dispose(); }
}

/** Run a decode, replacing library errors: they are long and full of paths, and the popup has room for two short lines. */
async function decoding(work) {
  try { return await work(); }
  catch (error) {
    if (/pixel limit/i.test(error.message)) throw new Error("Image too large. Use one under 80 megapixels.");
    throw new Error("Can't read this image. It may be damaged.", { cause: error });
  }
}

async function open(file) {
  const meta = await sharp(file).metadata();
  const input = meta.compression === "hevc" ? await decodeHeic(file, meta.icc) : file;
  return { meta, image: sharp(input, { limitInputPixels: MAX_PIXELS }).rotate() };
}

/** The image as an upright PNG: full size (up to maxPixels), with its transparency and colour profile. */
export const readImage = (file, maxPixels = MAX_PIXELS) => decoding(async () => {
  const { meta, image } = await open(file);
  const shrink = Math.sqrt(maxPixels / (meta.width * meta.height));
  if (shrink < 1) {
    const side = Math.floor(Math.max(meta.width, meta.height) * shrink);
    image.resize({ width: side, height: side, fit: "inside" });
  }
  if (meta.icc && meta.space === "srgb") image.keepIccProfile();
  return image.png().toBuffer();
});

/** The file's own bytes when it already has this format, so nothing is re-encoded. Otherwise null. */
export const sameFormat = (file, format) => decoding(async () => {
  const meta = await sharp(file).metadata();
  if (meta.format !== (format === "jpg" ? "jpeg" : format)) return null;
  await sharp(file, { limitInputPixels: MAX_PIXELS }).stats(); // decode once: never pass on a damaged file
  return fs.readFileSync(file);
});

/** Formats that lost nothing when saved, so we shouldn't either. */
export const isLossless = async (file) => ["png", "gif", "tiff"].includes((await sharp(file).metadata()).format);

const isSRGB = (icc) => icc.includes("sRGB") || icc.includes(Buffer.from("sRGB", "utf16le").swap16());

/** For PDF and DOCX pages: original JPEG bytes where possible, lossless PNG for lossless images, else a fine JPEG. */
export const pageImage = (file) => decoding(async () => {
  const { meta, image } = await open(file);
  const plainJpeg = meta.format === "jpeg" && (meta.orientation ?? 1) === 1 &&
    ["srgb", "b-w"].includes(meta.space) && (!meta.icc || isSRGB(meta.icc));
  if (plainJpeg) {
    await sharp(file, { limitInputPixels: MAX_PIXELS }).stats();
    return { type: "jpg", data: fs.readFileSync(file), width: meta.width, height: meta.height };
  }
  image.flatten({ background: "#ffffff" });
  const type = await isLossless(file) ? "png" : "jpg";
  if (type === "png") image.toColourspace("srgb").png();
  else image.jpeg(FINE_JPEG);
  const { data, info } = await image.toBuffer({ resolveWithObject: true });
  return { type, data, width: info.width, height: info.height };
});
