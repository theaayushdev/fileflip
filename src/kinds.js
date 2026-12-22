// File-type detection, kept free of heavy imports so the Electron process can use it.
import path from "node:path";

export const IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tif", ".tiff", ".avif", ".heic", ".heif"]);
const OFFICE_EXT = new Set([".doc", ".docx", ".odt", ".rtf", ".txt", ".ppt", ".pptx", ".odp", ".xls", ".xlsx", ".ods"]);

/** Every supported extension, without the dot. */
export const EXTENSIONS = [".pdf", ...IMAGE_EXT, ...OFFICE_EXT].map((e) => e.slice(1));

export const kindOf = (file) => {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (IMAGE_EXT.has(ext)) return "image";
  if (OFFICE_EXT.has(ext)) return "office";
  return null;
};
