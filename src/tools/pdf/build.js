/**
 * Builds PDFs from the workspace with pdf-lib (the maintained @cantoo fork,
 * which also handles encryption): page order and rotation, images as pages,
 * blank pages, watermark, page numbers, metadata, passwords and compression.
 *
 * Workspace model (see PdfTools.jsx):
 *   source: { id, kind: 'pdf' | 'image', bytes, password, mime, name }
 *   page:   { key, sourceId, index, rotation }   index null = blank page
 */
import { PDFDocument, degrees, rgb } from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { zipSync } from 'fflate';
import fontUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';
import { closePdf, openPdf, renderPage } from './render';

/** A4 portrait in points. Blank pages and image pages use it. */
const A4 = [595.28, 841.89];

const PRODUCER = 'app.ionelul.com';

let fontBytesPromise = null;
/** IBM Plex Sans covers Romanian (ș, ț) and the rest of Latin Extended. */
function loadFont() {
  fontBytesPromise ??= fetch(fontUrl).then((response) => response.arrayBuffer());
  return fontBytesPromise;
}

function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/** Converts any browser-readable image to PNG bytes (pdf-lib embeds JPG/PNG only). */
async function toPng(bytes, mime) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Visual page geometry, accounting for /Rotate. pdf-lib draws in unrotated
 * user space; `toUser` maps a point in visual space (origin bottom-left of
 * the page as displayed) back to user space, and `angle` converts a visual
 * text angle to the one to draw with.
 */
function visualFrame(page) {
  const box = page.getCropBox();
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  const odd = rotation === 90 || rotation === 270;
  const width = odd ? box.height : box.width;
  const height = odd ? box.width : box.height;
  const toUser = (vx, vy) => {
    switch (rotation) {
      case 90:
        return { x: box.x + box.width - vy, y: box.y + vx };
      case 180:
        return { x: box.x + box.width - vx, y: box.y + box.height - vy };
      case 270:
        return { x: box.x + vy, y: box.y + box.height - vx };
      default:
        return { x: box.x + vx, y: box.y + vy };
    }
  };
  return { width, height, toUser, angle: (visualAngle) => visualAngle + rotation };
}

/**
 * Draws `text` so that, as displayed, its centre sits at (cx, cy) in visual
 * coordinates, rotated by `angle` degrees counter-clockwise.
 */
function drawCentered(page, frame, text, { cx, cy, angle = 0, font, size, color, opacity }) {
  const width = font.widthOfTextAtSize(text, size);
  const capHeight = size * 0.7;
  const rad = (angle * Math.PI) / 180;
  // Baseline start = centre - rotate(width/2, capHeight/2).
  const sx = cx - (Math.cos(rad) * width) / 2 + (Math.sin(rad) * capHeight) / 2;
  const sy = cy - (Math.sin(rad) * width) / 2 - (Math.cos(rad) * capHeight) / 2;
  const start = frame.toUser(sx, sy);
  page.drawText(text, {
    x: start.x,
    y: start.y,
    size,
    font,
    color,
    opacity,
    rotate: degrees(frame.angle(angle)),
  });
}

/**
 * Text watermark.
 * @param {{ text, size, opacity, angle, color, position: 'center'|'top'|'bottom'|'tile' }} wm
 */
function drawWatermark(page, font, wm) {
  const frame = visualFrame(page);
  const style = { font, size: wm.size, color: hexToRgb(wm.color), opacity: wm.opacity / 100 };
  if (wm.position === 'tile') {
    const stepX = font.widthOfTextAtSize(wm.text, wm.size) * 0.9 + wm.size * 3;
    const stepY = wm.size * 5;
    for (let y = stepY / 2; y < frame.height + stepY; y += stepY) {
      const shift = (Math.round(y / stepY) % 2) * (stepX / 2);
      for (let x = -stepX / 2 + shift; x < frame.width + stepX; x += stepX) {
        drawCentered(page, frame, wm.text, { ...style, cx: x, cy: y, angle: wm.angle });
      }
    }
    return;
  }
  const cy = { center: frame.height / 2, top: frame.height - wm.size * 2, bottom: wm.size * 2 }[wm.position];
  drawCentered(page, frame, wm.text, { ...style, cx: frame.width / 2, cy, angle: wm.angle });
}

/**
 * @param {{ position: 'bottom-center'|'bottom-left'|'bottom-right'|'top-center'|'top-left'|'top-right',
 *           format: string, start: number, from: number, size: number, margin: number, color: string }} nb
 *   `format` uses {n} and {total}; `from` is the first workspace page (1-based) to number.
 */
function drawPageNumber(page, font, nb, number, total) {
  const frame = visualFrame(page);
  const text = nb.format.replaceAll('{n}', number).replaceAll('{total}', total);
  const [vertical, horizontal] = nb.position.split('-');
  const width = font.widthOfTextAtSize(text, nb.size);
  const margin = nb.margin;
  const cx = {
    left: margin + width / 2,
    center: frame.width / 2,
    right: frame.width - margin - width / 2,
  }[horizontal];
  const cy = vertical === 'top' ? frame.height - margin - nb.size * 0.35 : margin + nb.size * 0.35;
  drawCentered(page, frame, text, { cx, cy, font, size: nb.size, color: hexToRgb(nb.color), opacity: 1 });
}

/** Multi-line text whose top-left corner is at (x, y), in visual fractions. */
function drawTextBox(page, font, { text, x, y, size, color }) {
  const frame = visualFrame(page);
  const lineHeight = size * 1.2;
  text.split('\n').forEach((line, i) => {
    if (!line) return;
    // Baseline of line i, measured down from the box's top edge.
    const baseline = frame.height - y * frame.height - size * 0.95 - i * lineHeight;
    const start = frame.toUser(x * frame.width, baseline);
    try {
      page.drawText(line, { x: start.x, y: start.y, size, font, color: hexToRgb(color), rotate: degrees(frame.angle(0)) });
    } catch {
      // Characters the font can't encode are skipped rather than failing the file.
    }
  });
}

/**
 * True redaction: each page with boxes is rendered to an image, the boxes are
 * painted in, and the page is replaced by that image. Nothing under a box
 * (text, vectors, hidden layers) survives; other pages stay untouched.
 *
 * @param {Uint8Array} bytes  Unencrypted PDF.
 * @param {Map<number, Array<{x,y,w,h,label?}>>} boxes  Page index -> boxes in visual fractions;
 *   a box with a `label` gets it written inside ("[Person 1]").
 * @param {{ dpi: number, color: string, textColor?: string }} options
 */
export async function redactPdf(bytes, boxes, { dpi = 200, color = '#000000', textColor = '#ffffff' } = {}) {
  const view = await openPdf(bytes);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  try {
    for (const [index, list] of [...boxes].sort((a, b) => a[0] - b[0])) {
      if (!list.length) continue;
      const canvas = await renderPage(view, index, { dpi });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color;
      for (const box of list) {
        ctx.fillRect(box.x * canvas.width, box.y * canvas.height, box.w * canvas.width, box.h * canvas.height);
      }
      for (const box of list) if (box.label) drawLabel(ctx, box, canvas, textColor);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const image = await doc.embedPng(new Uint8Array(await blob.arrayBuffer()));
      const frame = visualFrame(doc.getPage(index));
      doc.removePage(index);
      const page = doc.insertPage(index, [frame.width, frame.height]);
      page.drawImage(image, { x: 0, y: 0, width: frame.width, height: frame.height });
    }
  } finally {
    await closePdf(view);
  }
  return doc.save({ useObjectStreams: true });
}

/** Writes a box's label centred inside it, shrunk to fit its width. */
function drawLabel(ctx, box, canvas, color) {
  const x = box.x * canvas.width;
  const y = box.y * canvas.height;
  const w = box.w * canvas.width;
  const h = box.h * canvas.height;
  let size = h * 0.6;
  ctx.font = `600 ${size}px sans-serif`;
  const width = ctx.measureText(box.label).width;
  if (width > w * 0.94) size *= (w * 0.94) / width;
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `600 ${Math.max(4, size)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(box.label, x + w / 2, y + h / 2);
  ctx.restore();
}

/** Draws an image given in visual page fractions (top-left origin), upright as displayed. */
function drawStamp(page, image, { x, y, w, h }) {
  const frame = visualFrame(page);
  const width = w * frame.width;
  const height = h * frame.height;
  const start = frame.toUser(x * frame.width, frame.height - (y + h) * frame.height);
  page.drawImage(image, { x: start.x, y: start.y, width, height, rotate: degrees(frame.angle(0)) });
}

/**
 * Adds an invisible, selectable text layer from OCR results, so scanned
 * pages become searchable without changing how they look.
 *
 * @param {Uint8Array} bytes  Unencrypted PDF.
 * @param {Map<number, { width: number, height: number, lines: Array }>} results
 *   Page index -> OCR result; boxes are pixels of the page rendered as displayed.
 */
export async function addOcrText(bytes, results) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await loadFont(), { subset: false });
  const pages = doc.getPages();
  for (const [index, result] of results) {
    const page = pages[index];
    const frame = visualFrame(page);
    const sx = frame.width / result.width;
    const sy = frame.height / result.height;
    for (const line of result.lines) {
      for (const word of line.words) {
        const { x0, y0, x1, y1 } = word.bbox;
        const boxWidth = (x1 - x0) * sx;
        const boxHeight = (y1 - y0) * sy;
        let size;
        try {
          // Size the text so its width matches the word on the page; that is
          // what makes selections line up with what the reader sees.
          size = boxWidth / font.widthOfTextAtSize(word.text, 1);
        } catch {
          continue; // a glyph the font can't encode
        }
        if (!Number.isFinite(size) || size <= 0) continue;
        size = Math.min(size, boxHeight * 1.6);
        // Baseline sits a little above the bottom of the box (descenders).
        const start = frame.toUser(x0 * sx, frame.height - y1 * sy + boxHeight * 0.18);
        try {
          page.drawText(word.text, { x: start.x, y: start.y, size, font, opacity: 0, rotate: degrees(frame.angle(0)) });
        } catch {
          // Skip words with characters outside the font.
        }
      }
    }
  }
  return doc.save({ useObjectStreams: true });
}

/** Loads each PDF source at most once per build. */
function sourceLoader(sources) {
  const cache = new Map();
  return (id) => {
    if (!cache.has(id)) {
      const source = sources.get(id);
      cache.set(
        id,
        PDFDocument.load(source.bytes, {
          ...(source.password != null ? { password: source.password } : {}),
          updateMetadata: false,
        }),
      );
    }
    return cache.get(id);
  };
}

/**
 * Assembles `pages` into a new PDF.
 *
 * @param {Array} pages
 * @param {Map<string, object>} sources
 * @param {object} [edits]
 * @param {object} [edits.watermark]   see drawWatermark; plus `pages: 'all' | Set<key>`
 * @param {object} [edits.numbers]     see drawPageNumber
 * @param {object} [edits.metadata]    { title, author, subject, keywords }
 * @param {object} [edits.protect]     { userPassword, ownerPassword, permissions }
 * @param {Map<string, Array>} [edits.stamps]  page key -> [{ png: Uint8Array, x, y, w, h }]
 *   Images (signatures) in visual page fractions, origin top-left.
 * @param {Map<string, Array>} [edits.texts]   page key -> [{ text, x, y, size, color }]
 *   Typed text (filling flat forms): x/y = top-left in visual fractions, size in pt.
 * @returns {Promise<Uint8Array>}
 */
export async function buildPdf(pages, sources, edits = {}) {
  const out = await PDFDocument.create();
  const load = sourceLoader(sources);

  // Copy each source's pages in one call so shared resources (fonts, images)
  // are copied once rather than per page.
  const copied = new Map(); // page key -> PDFPage
  const bySource = new Map();
  for (const page of pages) {
    if (page.index == null) continue;
    const source = sources.get(page.sourceId);
    if (source.kind !== 'pdf') continue;
    if (!bySource.has(page.sourceId)) bySource.set(page.sourceId, []);
    bySource.get(page.sourceId).push(page);
  }
  for (const [sourceId, list] of bySource) {
    const doc = await load(sourceId);
    const copies = await out.copyPages(
      doc,
      list.map((page) => page.index),
    );
    list.forEach((page, i) => copied.set(page.key, copies[i]));
  }

  const embeddedImages = new Map();
  for (const page of pages) {
    let pdfPage;
    if (page.index == null) {
      pdfPage = out.addPage(A4);
    } else if (sources.get(page.sourceId).kind === 'image') {
      const source = sources.get(page.sourceId);
      if (!embeddedImages.has(source.id)) {
        const image =
          source.mime === 'image/jpeg'
            ? await out.embedJpg(source.bytes)
            : await out.embedPng(source.mime === 'image/png' ? source.bytes : await toPng(source.bytes, source.mime));
        embeddedImages.set(source.id, image);
      }
      const image = embeddedImages.get(source.id);
      // Long side = A4 long side; keeps the photo's proportions.
      const scale = A4[1] / Math.max(image.width, image.height);
      pdfPage = out.addPage([image.width * scale, image.height * scale]);
      pdfPage.drawImage(image, { x: 0, y: 0, width: image.width * scale, height: image.height * scale });
    } else {
      pdfPage = out.addPage(copied.get(page.key));
    }
    if (page.rotation) {
      pdfPage.setRotation(degrees((pdfPage.getRotation().angle + page.rotation) % 360));
    }
  }

  if (edits.texts?.size) {
    out.registerFontkit(fontkit);
    const font = await out.embedFont(await loadFont(), { subset: false });
    const outPages = out.getPages();
    pages.forEach((page, i) => {
      for (const box of edits.texts.get(page.key) ?? []) drawTextBox(outPages[i], font, box);
    });
  }

  if (edits.watermark || edits.numbers) {
    out.registerFontkit(fontkit);
    // Subsetting is broken in @pdf-lib/fontkit with this font, so the whole
    // font is embedded (~100 kB) - only when text is actually added.
    const font = await out.embedFont(await loadFont(), { subset: false });
    const outPages = out.getPages();
    const total = outPages.length;
    outPages.forEach((pdfPage, i) => {
      const key = pages[i].key;
      const wm = edits.watermark;
      if (wm && (wm.pages === 'all' || wm.pages.has(key))) drawWatermark(pdfPage, font, wm);
      const nb = edits.numbers;
      if (nb && i + 1 >= nb.from) {
        drawPageNumber(pdfPage, font, nb, nb.start + i + 1 - nb.from, nb.start + total - nb.from);
      }
    });
  }

  if (edits.stamps?.size) {
    const images = new Map();
    const outPages = out.getPages();
    for (const [i, page] of pages.entries()) {
      for (const stamp of edits.stamps.get(page.key) ?? []) {
        if (!images.has(stamp.png)) images.set(stamp.png, await out.embedPng(stamp.png));
        drawStamp(outPages[i], images.get(stamp.png), stamp);
      }
    }
  }

  const meta = edits.metadata ?? {};
  out.setTitle(meta.title ?? '');
  out.setAuthor(meta.author ?? '');
  out.setSubject(meta.subject ?? '');
  out.setKeywords(meta.keywords ? meta.keywords.split(',').map((k) => k.trim()).filter(Boolean) : []);
  out.setProducer(PRODUCER);
  out.setCreator(PRODUCER);

  let bytes = await out.save({ useObjectStreams: true });

  if (edits.protect) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    doc.encrypt({
      userPassword: edits.protect.userPassword,
      ownerPassword: edits.protect.ownerPassword || edits.protect.userPassword,
      permissions: edits.protect.permissions,
    });
    bytes = await doc.save({ useObjectStreams: true });
  }
  return bytes;
}

const RASTER = {
  strong: { dpi: 150, quality: 0.72 },
  extreme: { dpi: 100, quality: 0.55 },
};

/**
 * Strong compression: every page becomes a JPEG at a modest resolution. Big
 * savings on scans and image-heavy PDFs; text stops being selectable. Pure
 * text/vector PDFs can come out bigger, so callers compare sizes.
 *
 * @param {Uint8Array} bytes  An unencrypted PDF (e.g. from buildPdf).
 * @param {'strong'|'extreme'} level
 */
export async function rasterizePdf(bytes, level, meta = {}) {
  const { dpi, quality } = RASTER[level];
  const doc = await openPdf(bytes);
  const out = await PDFDocument.create();
  for (let i = 0; i < doc.numPages; i++) {
    const page = await doc.getPage(i + 1);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = await renderPage(doc, i, { dpi });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    const image = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const pdfPage = out.addPage([viewport.width, viewport.height]);
    pdfPage.drawImage(image, { x: 0, y: 0, width: viewport.width, height: viewport.height });
  }
  await closePdf(doc);
  out.setTitle(meta.title ?? '');
  out.setAuthor(meta.author ?? '');
  out.setProducer(PRODUCER);
  out.setCreator(PRODUCER);
  return out.save({ useObjectStreams: true });
}

/** Bundles files into one ZIP (stored, since PDFs/JPEGs are already compressed). */
export function zip(files) {
  return zipSync(Object.fromEntries(files.map(({ name, bytes }) => [name, [bytes, { level: 0 }]])));
}
