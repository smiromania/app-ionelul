import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';

/** A PDF with `count` A4 pages, each labelled "<label> <n>", as a file payload for setInputFiles. */
export async function pdfFile(count, name = 'sample.pdf', label = 'Page') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= count; i++) doc.addPage([595, 842]).drawText(`${label} ${i}`, { x: 72, y: 760, size: 32, font });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

const FONTS = fileURLToPath(new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));

/** Text of every page of a PDF, one string per page. */
export async function pdfText(buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: false, isEvalSupported: false, standardFontDataUrl: FONTS }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    pages.push(items.map((item) => item.str).join(' ').replace(/\s+/g, ' '));
  }
  return pages;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** An RGB PNG, solid or with a second colour on its right half, as a file payload for setInputFiles. */
export function pngFile(width, height, [r, g, b] = [200, 40, 40], name = 'image.png', right = [r, g, b]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(x < width / 2 ? [r, g, b] : right, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return { name, mimeType: 'image/png', buffer: png };
}

/** A 300×200 solid blue (40, 120, 200) JPEG XL, typed as browsers without JXL support report it. */
export function jxlFile(name = 'blue.jxl') {
  return { name, mimeType: 'application/octet-stream', buffer: readFileSync(new URL('./media/blue.jxl', import.meta.url)) };
}

/** Width and height of each page of a PDF, in points. */
export async function pdfPageSizes(buffer) {
  const doc = await PDFDocument.load(buffer);
  return doc.getPages().map((page) => page.getSize()).map(({ width, height }) => [Math.round(width), Math.round(height)]);
}

/** A one-page PDF with `rows` drawn as aligned text columns (no lines), like a price list. */
export async function tablePdf(rows, name = 'table.pdf') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  rows.forEach((cells, r) => cells.forEach((text, c) => page.drawText(text, { x: 60 + c * 160, y: 760 - r * 22, size: 12, font })));
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}
