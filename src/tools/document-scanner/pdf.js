/**
 * Minimal PDF writer: one JPEG per page, centred and scaled to fit. JPEG data
 * goes in as-is (DCTDecode), so there is no re-encoding and no PDF library.
 */

const encoder = new TextEncoder();

/** Page sizes in PDF points (1/72 inch), portrait. */
export const PAGE_SIZES = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

/**
 * @param {Array<{ jpeg: Uint8Array, width: number, height: number,
 *                 pageWidth: number, pageHeight: number }>} pages
 *   Image size in pixels and page size in points.
 * @returns {Blob}
 */
export function buildPdf(pages, { title = 'Scan', producer = 'app.ionelul.com' } = {}) {
  const chunks = [];
  const offsets = [];
  let length = 0;

  const write = (part) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id, body) => {
    offsets[id] = length;
    write(`${id} 0 obj\n`);
    for (const part of [].concat(body)) write(part);
    write('\nendobj\n');
  };
  const escape = (text) => text.replace(/[\\()]/g, (c) => `\\${c}`);

  // Object ids: 1 catalog, 2 page tree, 3 info, then 3 per page.
  const pageIds = pages.map((_, i) => 4 + i * 3);

  write('%PDF-1.4\n%âãÏÓ\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  object(3, `<< /Title (${escape(title)}) /Producer (${escape(producer)}) >>`);

  pages.forEach((page, i) => {
    const pageId = pageIds[i];
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const fit = Math.min(page.pageWidth / page.width, page.pageHeight / page.height);
    const w = page.width * fit;
    const h = page.height * fit;
    const x = (page.pageWidth - w) / 2;
    const y = (page.pageHeight - h) / 2;
    const content = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;

    object(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.pageWidth.toFixed(2)} ${page.pageHeight.toFixed(2)}] ` +
        `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    object(contentId, [`<< /Length ${content.length} >>\nstream\n`, content, '\nendstream']);
    object(imageId, [
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      '\nendstream',
    ]);
  });

  const count = 4 + pages.length * 3;
  const xref = length;
  write(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) write(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}
