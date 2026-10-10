import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';

/** A PDF with `count` A4 pages, each labelled with its number, as a file payload for setInputFiles. */
export async function pdfFile(count, name = 'sample.pdf') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= count; i++) doc.addPage([595, 842]).drawText(`Page ${i}`, { x: 72, y: 760, size: 32, font });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}
