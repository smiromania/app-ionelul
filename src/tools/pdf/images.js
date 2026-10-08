/**
 * Images to PDF: one image per page, with paper size, orientation, margins
 * and fit/fill. Images are embedded as-is when possible (JPEG/PNG, upright,
 * no cropping); otherwise they go through a canvas first.
 */
import { PDFDocument } from '@cantoo/pdf-lib';

/** Points, portrait. */
const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
/** Images placed at their own size count 96 px as one inch, like browsers do. */
const PX_TO_PT = 72 / 96;
/** Longest side kept when compressing (300 DPI on A4). */
const COMPRESS_MAX = 3508;

/**
 * @param {Array<{ bytes: Uint8Array, mime: string, rotation: number, photo?: boolean }>} items
 *   `photo`: re-encode as JPEG (HEIC photos arrive converted to large PNGs).
 * @param {object} o
 * @param {'a4'|'letter'|'fit'} o.pageSize
 * @param {'auto'|'portrait'|'landscape'} o.orientation
 * @param {number} o.margin    points
 * @param {'contain'|'cover'} o.fit
 * @param {boolean} o.compress Re-encode as JPEG (85%) and cap the resolution.
 * @param {string} [o.title]
 */
export async function imagesToPdf(items, o) {
  const doc = await PDFDocument.create();
  for (const item of items) {
    const bitmap = await createImageBitmap(new Blob([item.bytes], { type: item.mime }));
    const odd = item.rotation % 180 !== 0;
    const imgW = odd ? bitmap.height : bitmap.width;
    const imgH = odd ? bitmap.width : bitmap.height;

    // Page and the box the image goes in.
    let pageW;
    let pageH;
    if (o.pageSize === 'fit') {
      pageW = imgW * PX_TO_PT + 2 * o.margin;
      pageH = imgH * PX_TO_PT + 2 * o.margin;
    } else {
      const [shortSide, longSide] = PAPER[o.pageSize];
      const landscape = o.orientation === 'landscape' || (o.orientation === 'auto' && imgW > imgH);
      [pageW, pageH] = landscape ? [longSide, shortSide] : [shortSide, longSide];
    }
    const boxW = pageW - 2 * o.margin;
    const boxH = pageH - 2 * o.margin;

    // Cover mode crops the image to the box's proportions.
    let crop = { x: 0, y: 0, w: imgW, h: imgH };
    if (o.fit === 'cover' && o.pageSize !== 'fit') {
      const boxRatio = boxW / boxH;
      if (imgW / imgH > boxRatio) {
        const w = imgH * boxRatio;
        crop = { x: (imgW - w) / 2, y: 0, w, h: imgH };
      } else {
        const h = imgW / boxRatio;
        crop = { x: 0, y: (imgH - h) / 2, w: imgW, h };
      }
    }
    const cropped = crop.w !== imgW || crop.h !== imgH;

    let image;
    const asIs =
      !item.rotation && !cropped && !o.compress && !item.photo && (item.mime === 'image/jpeg' || item.mime === 'image/png');
    if (asIs) {
      image = item.mime === 'image/jpeg' ? await doc.embedJpg(item.bytes) : await doc.embedPng(item.bytes);
    } else {
      const scale = o.compress ? Math.min(1, COMPRESS_MAX / Math.max(crop.w, crop.h)) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(crop.w * scale));
      canvas.height = Math.max(1, Math.round(crop.h * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.scale(scale, scale);
      ctx.translate(-crop.x, -crop.y);
      // Draw rotated into the upright image space.
      ctx.translate(imgW / 2, imgH / 2);
      ctx.rotate((item.rotation * Math.PI) / 180);
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      const jpeg = o.compress || item.photo || item.mime === 'image/jpeg';
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', 0.85));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      image = jpeg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    }
    bitmap.close();

    const fit = Math.min(boxW / image.width, boxH / image.height);
    const w = image.width * fit;
    const h = image.height * fit;
    const page = doc.addPage([pageW, pageH]);
    page.drawImage(image, { x: (pageW - w) / 2, y: (pageH - h) / 2, width: w, height: h });
  }
  doc.setTitle(o.title ?? '');
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');
  return doc.save({ useObjectStreams: true });
}
