// Generates the made-up sample files in docs/samples (used for docs, demo and manual testing).
//   node scripts/make-samples.js
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";

const OUT = path.resolve("docs/samples");
fs.mkdirSync(OUT, { recursive: true });

const W = 1012, H = 638; // ID-1 card proportions at ~300 dpi
const card = (title, body) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" rx="36" fill="#f4f1ea"/>
  <rect x="0" y="0" width="${W}" height="96" rx="36" fill="#3d5a80"/>
  <rect x="0" y="60" width="${W}" height="36" fill="#3d5a80"/>
  <text x="40" y="62" font-family="Ubuntu, Arial, sans-serif" font-size="34" font-weight="700" fill="#fff">SAMPLE IDENTITY CARD</text>
  <text x="${W - 40}" y="62" text-anchor="end" font-family="Ubuntu, Arial, sans-serif" font-size="26" fill="#dfe7f2">${title}</text>
  ${body}
  <text x="${W / 2}" y="${H / 2 + 40}" text-anchor="middle" font-family="Ubuntu, Arial, sans-serif" font-size="150" font-weight="700" fill="#3d5a80" fill-opacity="0.07" transform="rotate(-18 ${W / 2} ${H / 2})">SAMPLE</text>
</svg>`;

const field = (y, label, value) => `
  <text x="330" y="${y}" font-family="Ubuntu, Arial, sans-serif" font-size="22" fill="#6b7280">${label}</text>
  <text x="330" y="${y + 34}" font-family="Ubuntu, Arial, sans-serif" font-size="30" fill="#111827">${value}</text>`;

const front = card("FRONT", `
  <rect x="48" y="140" width="240" height="300" rx="14" fill="#d9dee7"/>
  <circle cx="168" cy="250" r="62" fill="#b5bfce"/>
  <path d="M78 440c10-70 50-104 90-104s80 34 90 104z" fill="#b5bfce"/>
  ${field(160, "Name", "Jane Example")}
  ${field(250, "Date of birth", "2000-01-01")}
  ${field(340, "ID number", "00-00-00-00000")}
  <text x="48" y="560" font-family="Ubuntu, Arial, sans-serif" font-size="22" fill="#6b7280">Not a real document — generated for fileflip's demo.</text>`);

const back = card("BACK", `
  ${field(160, "Address", "1 Sample Street, Example City")}
  ${field(250, "Issued", "2024-06-15")}
  <rect x="48" y="140" width="240" height="140" rx="14" fill="none" stroke="#9ca3af" stroke-width="3" stroke-dasharray="10 8"/>
  <text x="168" y="218" text-anchor="middle" font-family="Ubuntu, Arial, sans-serif" font-size="22" fill="#9ca3af">Thumb (L)</text>
  <rect x="48" y="300" width="240" height="140" rx="14" fill="none" stroke="#9ca3af" stroke-width="3" stroke-dasharray="10 8"/>
  <text x="168" y="378" text-anchor="middle" font-family="Ubuntu, Arial, sans-serif" font-size="22" fill="#9ca3af">Thumb (R)</text>
  <path d="M600 470c30-40 60 20 90-10s50-30 80 0" fill="none" stroke="#111827" stroke-width="3"/>
  <text x="680" y="520" text-anchor="middle" font-family="Ubuntu, Arial, sans-serif" font-size="22" fill="#6b7280">Signature</text>
  <text x="48" y="560" font-family="Ubuntu, Arial, sans-serif" font-size="22" fill="#6b7280">Not a real document — generated for fileflip's demo.</text>`);

const frontPng = await sharp(Buffer.from(front)).png().toBuffer();
const backPng = await sharp(Buffer.from(back)).png().toBuffer();
fs.writeFileSync(path.join(OUT, "id-front.png"), frontPng);
await sharp(backPng).jpeg({ quality: 90 }).toFile(path.join(OUT, "id-back.jpg"));

// The same card as a 2-page PDF — like a scan you'd get from a photocopy shop.
const pdf = await PDFDocument.create();
for (const png of [frontPng, backPng]) {
  // put each card on an A5-landscape page with a margin, like a scan
  const img = await pdf.embedPng(png);
  const page = pdf.addPage([595, 420]);
  const w = 480, h = (w * H) / W;
  page.drawImage(img, { x: (595 - w) / 2, y: (420 - h) / 2, width: w, height: h });
}
fs.writeFileSync(path.join(OUT, "id-card.pdf"), await pdf.save());
console.log("samples written to", OUT);
