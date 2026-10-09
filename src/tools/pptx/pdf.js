/**
 * Draws a parsed deck (see parse.js) into a PDF with pdf-lib: one page per
 * slide, at the slide's own size. Text is set in IBM Plex Sans, which covers
 * Latin, Romanian and Cyrillic; other scripts fall back to "?".
 */
import { PDFDocument, clip, degrees, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import boldUrl from '../../assets/fonts/IBMPlexSans-Bold.ttf?url';
import regularUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';

let fontBytes = null;
const loadFonts = () => (fontBytes ??= Promise.all([regularUrl, boldUrl].map((url) => fetch(url).then((r) => r.arrayBuffer()))));

const toRgb = (hex) => rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);

// --- Text -------------------------------------------------------------------------

function cleaner(font) {
  const known = new Set(font.getCharacterSet());
  const SPACES = new Set([0xa0, 0x2007, 0x202f]);
  // Control characters, zero-width marks, the byte order mark and the emoji variation selector.
  const dropped = (code) => code < 9 || (code > 10 && code < 32) || (code >= 0x200b && code <= 0x200f) || code === 0xfeff || code === 0xfe0f;
  return (text) =>
    [...text.replace(/\t/g, '    ')]
      .map((char) => (SPACES.has(char.codePointAt(0)) ? ' ' : char))
      .filter((char) => !dropped(char.codePointAt(0)))
      .map((char) => (char === '\n' || known.has(char.codePointAt(0)) ? char : '?'))
      .join('');
}

/**
 * Breaks paragraphs into lines that fit `width`.
 * Each line: { segments: [{ text, font, size, color, italic, width }], x, height, bullet?, gap }
 */
function layoutParagraphs(paragraphs, width, fonts, scale) {
  const lines = [];
  paragraphs.forEach((para, index) => {
    const size = para.size * scale;
    const lineHeight = para.lnSpc?.pts ? para.lnSpc.pts : size * 1.2 * (para.lnSpc?.pct ?? 1);
    const gap = index === 0 ? 0 : para.spcBef?.pts ? para.spcBef.pts * scale : para.spcBef?.pct ? para.spcBef.pct * size * 1.2 : 0;
    const textX = Math.max(0, para.marL);
    const bulletX = Math.max(0, para.marL + para.indent);
    const available = Math.max(20, width - textX);

    let line = { segments: [], width: 0, size: 0 };
    const rows = [];
    const flush = () => {
      rows.push(line);
      line = { segments: [], width: 0, size: 0 };
    };
    for (const run of para.runs) {
      const font = run.bold ? fonts.bold : fonts.regular;
      const runSize = run.size * scale;
      if (run.text === '\n') {
        line.size = Math.max(line.size, runSize);
        flush();
        continue;
      }
      for (const token of fonts.clean(run.text).match(/\S+\s*|\s+/g) ?? []) {
        const trimmed = token.trimEnd();
        const w = font.widthOfTextAtSize(trimmed, runSize);
        if (line.width + w > available && line.segments.length) flush();
        // A word wider than the box is broken by characters.
        let rest = token;
        let restWidth = font.widthOfTextAtSize(rest, runSize);
        while (restWidth > available && rest.length > 1 && !line.segments.length) {
          let cut = rest.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), runSize) > available) cut--;
          line.segments.push({ text: rest.slice(0, cut), font, size: runSize, color: run.color, italic: run.italic, width: font.widthOfTextAtSize(rest.slice(0, cut), runSize) });
          line.size = Math.max(line.size, runSize);
          flush();
          rest = rest.slice(cut);
          restWidth = font.widthOfTextAtSize(rest, runSize);
        }
        line.segments.push({ text: rest, font, size: runSize, color: run.color, italic: run.italic, width: restWidth, trimmed: font.widthOfTextAtSize(rest.trimEnd(), runSize) });
        line.width += restWidth;
        line.size = Math.max(line.size, runSize);
      }
    }
    flush();

    rows.forEach((row, i) => {
      const rowSize = row.size || size;
      lines.push({
        segments: row.segments,
        width: row.segments.reduce((sum, seg, k) => sum + (k === row.segments.length - 1 ? (seg.trimmed ?? seg.width) : seg.width), 0),
        x: textX,
        available,
        algn: para.algn,
        size: rowSize,
        height: para.lnSpc?.pts ? lineHeight : rowSize * 1.2 * (para.lnSpc?.pct ?? 1),
        gap: i === 0 ? gap : 0,
        bullet: i === 0 && para.bullet ? { text: fonts.clean(para.bullet.char), x: bulletX, color: para.bulletColor, size: rowSize } : null,
      });
    });
  });
  return lines;
}

const totalHeight = (lines) => lines.reduce((sum, line) => sum + line.gap + line.height, 0);

function drawLines(page, lines, left, top, pageHeight, fonts) {
  let y = top;
  for (const line of lines) {
    y += line.gap;
    const baseline = pageHeight - (y + line.size * 0.95);
    if (line.bullet) {
      page.drawText(line.bullet.text, { x: left + line.bullet.x, y: baseline, size: line.bullet.size, font: fonts.regular, color: toRgb(line.bullet.color.color), opacity: line.bullet.color.alpha });
    }
    const offset = line.algn === 'ctr' ? (line.available - line.width) / 2 : line.algn === 'r' ? line.available - line.width : 0;
    let x = left + line.x + Math.max(0, offset);
    for (const seg of line.segments) {
      page.drawText(seg.text, { x, y: baseline, size: seg.size, font: seg.font, color: toRgb(seg.color.color), opacity: seg.color.alpha, ...(seg.italic ? { ySkew: degrees(12) } : {}) });
      x += seg.width;
    }
    y += line.height;
  }
}

function drawText(page, text, box, pageHeight, fonts) {
  const { body, paragraphs } = text;
  const width = box.w - body.l - body.r;
  const lines = layoutParagraphs(paragraphs, body.wrap ? width : 1e6, fonts, body.fontScale);
  const room = box.h - body.t - body.b;
  const spare = room - totalHeight(lines);
  const offset = body.anchor === 'ctr' ? spare / 2 : body.anchor === 'b' ? spare : 0;
  drawLines(page, lines, box.x + body.l, box.y + body.t + offset, pageHeight, fonts);
}

// --- Shapes -----------------------------------------------------------------------

function shapePath(kind, w, h, flipV) {
  const f = (y) => (flipV ? h - y : y);
  switch (kind) {
    case 'ellipse':
      return `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 0 0 ${h / 2} Z`;
    case 'roundRect':
    case 'flowChartTerminator': {
      const r = Math.min(w, h) * (kind === 'flowChartTerminator' ? 0.5 : 0.1667);
      return `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
    }
    case 'triangle':
      return `M ${w / 2} ${f(0)} L ${w} ${f(h)} L 0 ${f(h)} Z`;
    case 'diamond':
      return `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`;
    default:
      return `M 0 0 H ${w} V ${h} H 0 Z`;
  }
}

/** A point `dx`, `dy` from the centre (cx, cy), after turning `rot` degrees clockwise, in slide points. */
function turned(cx, cy, dx, dy, rot) {
  const a = (rot * Math.PI) / 180;
  return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
}

function drawShape(page, item, pageHeight) {
  const { x, y, w, h, kind, fill, line } = item;
  if (kind === 'line' || kind === 'straightConnector1') {
    if (!line) return;
    const x1 = item.flipH ? x + w : x;
    const x2 = item.flipH ? x : x + w;
    const y1 = item.flipV ? y + h : y;
    const y2 = item.flipV ? y : y + h;
    page.drawLine({ start: { x: x1, y: pageHeight - y1 }, end: { x: x2, y: pageHeight - y2 }, thickness: Math.max(0.25, line.width), color: toRgb(line.color.color), opacity: line.color.alpha });
    return;
  }
  const origin = item.rot ? turned(x + w / 2, y + h / 2, -w / 2, -h / 2, item.rot) : { x, y };
  page.drawSvgPath(shapePath(kind, w, h, item.flipV), {
    x: origin.x,
    y: pageHeight - origin.y,
    ...(item.rot ? { rotate: degrees(-item.rot) } : {}),
    ...(fill ? { color: toRgb(fill.color), opacity: fill.alpha } : {}),
    ...(line ? { borderColor: toRgb(line.color.color), borderWidth: Math.max(0.25, line.width), borderOpacity: line.color.alpha } : {}),
  });
}

// --- Images -----------------------------------------------------------------------

/** Formats pdf-lib can't embed are redrawn as PNG through a canvas. */
async function toPng(data, ext) {
  const type = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'tif' || ext === 'tiff' ? 'tiff' : ext}`;
  const bitmap = await createImageBitmap(new Blob([data], { type }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

async function embed(doc, cache, item) {
  if (cache.has(item.data)) return cache.get(item.data);
  let image = null;
  try {
    if (item.ext === 'png') image = await doc.embedPng(item.data);
    else if (item.ext === 'jpg' || item.ext === 'jpeg') image = await doc.embedJpg(item.data);
    else if (['gif', 'bmp', 'webp', 'svg', 'tif', 'tiff'].includes(item.ext)) image = await doc.embedPng(await toPng(item.data, item.ext));
  } catch (error) {
    console.error(error);
  }
  cache.set(item.data, image);
  return image;
}

function drawImage(page, image, item, pageHeight) {
  const { x, y, w, h, crop } = item;
  if (!crop || (!crop.l && !crop.t && !crop.r && !crop.b)) {
    const bottomLeft = item.rot ? turned(x + w / 2, y + h / 2, -w / 2, h / 2, item.rot) : { x, y: y + h };
    page.drawImage(image, { x: bottomLeft.x, y: pageHeight - bottomLeft.y, width: w, height: h, ...(item.rot ? { rotate: degrees(-item.rot) } : {}) });
    return;
  }
  // Cropped: draw the whole picture larger and clip to the frame.
  const visibleW = 1 - crop.l - crop.r;
  const visibleH = 1 - crop.t - crop.b;
  const fullW = w / Math.max(0.01, visibleW);
  const fullH = h / Math.max(0.01, visibleH);
  const left = x - crop.l * fullW;
  const top = y - crop.t * fullH;
  page.pushOperators(pushGraphicsState(), rectangle(x, pageHeight - y - h, w, h), clip(), endPath());
  page.drawImage(image, { x: left, y: pageHeight - top - fullH, width: fullW, height: fullH });
  page.pushOperators(popGraphicsState());
}

// --- Tables -----------------------------------------------------------------------

function drawTable(page, item, pageHeight, fonts) {
  const sum = item.cols.reduce((a, b) => a + b, 0) || item.w;
  const k = item.w / sum;
  const cols = item.cols.map((c) => c * k);
  let y = item.y;
  for (const row of item.rows) {
    // Rows grow to fit their text, as PowerPoint does.
    const laid = row.cells.map((cell, i) => (cell.paragraphs ? layoutParagraphs(cell.paragraphs, Math.max(10, cols[i] - 14.4), fonts, 1) : []));
    const needed = Math.max(...laid.map((lines) => totalHeight(lines) + 7.2), 0);
    const height = Math.max(row.h, needed);
    let x = item.x;
    row.cells.forEach((cell, i) => {
      const w = cols.slice(i, i + cell.span).reduce((a, b) => a + b, 0);
      if (!cell.merged) {
        page.drawRectangle({
          x,
          y: pageHeight - y - height,
          width: w,
          height,
          borderColor: rgb(0.78, 0.78, 0.78),
          borderWidth: 0.5,
          ...(cell.fill ? { color: toRgb(cell.fill.color), opacity: cell.fill.alpha } : {}),
        });
        drawLines(page, laid[i], x + 7.2, y + 3.6, pageHeight, fonts);
      }
      x += cols[i];
    });
    y += height;
  }
}

// --- Document ---------------------------------------------------------------------

/**
 * @param {ReturnType<import('./parse').parsePptx>} deck
 * @param {{ includeHidden?: boolean, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function deckToPdf(deck, { includeHidden = false, onProgress } = {}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await doc.embedFont(regularBytes, { subset: false });
  const bold = await doc.embedFont(boldBytes, { subset: false });
  const fonts = { regular, bold, clean: cleaner(regular) };
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');

  const cache = new Map();
  const slides = deck.slides.filter((slide) => includeHidden || !slide.hidden);
  for (const [index, slide] of slides.entries()) {
    const page = doc.addPage([deck.width, deck.height]);
    const pageHeight = deck.height;
    page.drawRectangle({ x: 0, y: 0, width: deck.width, height: pageHeight, color: toRgb(slide.background.color) });

    for (const item of slide.items) {
      if (item.kind === 'image') {
        const image = await embed(doc, cache, item);
        if (image) drawImage(page, image, item, pageHeight);
        else page.drawRectangle({ x: item.x, y: pageHeight - item.y - item.h, width: item.w, height: item.h, color: rgb(0.94, 0.94, 0.94) });
      } else if (item.kind === 'table') {
        drawTable(page, item, pageHeight, fonts);
      } else if (item.kind === 'placeholder') {
        page.drawRectangle({ x: item.x, y: pageHeight - item.y - item.h, width: item.w, height: item.h, color: rgb(0.95, 0.95, 0.95), borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.5 });
      } else {
        if (item.fill || item.line) drawShape(page, item, pageHeight);
        if (item.text) drawText(page, item.text, item, pageHeight, fonts);
      }
    }
    onProgress?.(index + 1, slides.length);
    // Let the page paint between slides.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return doc.save();
}
