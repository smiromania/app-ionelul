/**
 * Compares two PDFs. The words of both documents are read with their place on
 * the page (OCR where a page has no text) and compared across the whole
 * document, so text pushed to the next page is not a change. Pages can also
 * be compared as pictures, for drawings, stamps and layout.
 */
import { diffArrays } from 'diff';
import { closePdf, openPdf, renderPage } from '../pdf/render';
import { itemBox } from '../pdf/search';

/** Give up on a comparison that takes longer than this (ms). */
const TIMEOUT = 20000;

export { PasswordError } from '../pdf/render';

export async function openDocument(file, password) {
  const doc = await openPdf(new Uint8Array(await file.arrayBuffer()), password);
  return { name: file.name, doc, pages: doc.numPages, close: () => closePdf(doc) };
}

/** Joins text runs that touch, so a word split into several runs stays one word. */
async function pageWords(doc, index) {
  const page = await doc.getPage(index + 1);
  const viewport = page.getViewport({ scale: 1 });
  const { items, styles } = await page.getTextContent();
  const words = [];
  let open = null; // the word the previous run ended in, if it had no space after it
  let lastEnd = null;
  for (const item of items) {
    if (item.str) {
      const [, , , , x, y] = item.transform;
      const size = Math.hypot(item.transform[2], item.transform[3]) || item.height || 10;
      const touches = lastEnd && Math.abs(lastEnd.y - y) < size * 0.3 && Math.abs(lastEnd.x - x) < size * 0.12;
      if (!touches) open = null;
      for (const match of item.str.matchAll(/\S+/g)) {
        const box = itemBox(item, styles[item.fontName]?.fontFamily, viewport, match.index, match.index + match[0].length);
        if (open && match.index === 0) {
          open.text += match[0];
          open.boxes.push(box);
        } else words.push((open = { text: match[0], page: index, boxes: [box] }));
      }
      if (/\s$/.test(item.str)) open = null;
      lastEnd = { x: x + item.width, y };
    }
    if (item.hasEOL) {
      open = null;
      lastEnd = null;
    }
  }
  page.cleanup();
  return words;
}

/** Every word of a document; pages without text are read with OCR when `languages` is set. */
export async function readWords({ doc, pages }, { languages, onProgress, signal } = {}) {
  const words = [];
  const scanned = [];
  let ocr = null;
  try {
    for (let i = 0; i < pages; i++) {
      if (signal?.aborted) throw new Error('cancelled');
      const found = await pageWords(doc, i);
      if (!found.length) {
        scanned.push(i);
        if (languages) {
          const { createOcr, recognize } = await import('../pdf/ocr');
          ocr ??= await createOcr(languages);
          const canvas = await renderPage(doc, i, { dpi: 200 });
          const { lines } = await recognize(ocr, canvas, { romanian: languages.includes('ron') });
          for (const { text, bbox } of lines.flatMap((line) => line.words))
            found.push({ text, page: i, boxes: [{ x: bbox.x0 / canvas.width, y: bbox.y0 / canvas.height, w: (bbox.x1 - bbox.x0) / canvas.width, h: (bbox.y1 - bbox.y0) / canvas.height }] });
        }
      }
      words.push(...found);
      onProgress?.((i + 1) / pages);
    }
  } finally {
    await ocr?.terminate();
  }
  return { words, scanned };
}

/** Words as compared: optionally without case or punctuation. */
function keyOf(text, { ignoreCase, ignorePunctuation }) {
  let key = text.normalize('NFKC').replace(/\u00ad/g, '');
  if (ignorePunctuation) key = key.replace(/[^\p{L}\p{N}]/gu, '');
  return ignoreCase ? key.toLowerCase() : key;
}

/**
 * The changes from `a` to `b` (words from readWords), in reading order:
 * [{ type: 'added' | 'removed' | 'changed', before, after, a: words, b: words, pageA, pageB }].
 */
export function compareWords(a, b, options = {}) {
  const usable = (words) => words.map((word) => ({ word, key: keyOf(word.text, options) })).filter(({ key }) => key);
  const left = usable(a);
  const right = usable(b);
  const parts = diffArrays(
    left.map(({ key }) => key),
    right.map(({ key }) => key),
    { timeout: TIMEOUT },
  );
  if (!parts) throw Object.assign(new Error('too different'), { code: 'timeout' });
  const changes = [];
  let i = 0;
  let j = 0;
  let open = null;
  for (const part of parts) {
    if (!part.added && !part.removed) {
      i += part.count;
      j += part.count;
      open = null;
      continue;
    }
    if (!open) changes.push((open = { a: [], b: [], pageA: (left[i] ?? left[i - 1])?.word.page ?? 0, pageB: (right[j] ?? right[j - 1])?.word.page ?? 0 }));
    if (part.removed) {
      open.a.push(...left.slice(i, i + part.count).map(({ word }) => word));
      i += part.count;
    } else {
      open.b.push(...right.slice(j, j + part.count).map(({ word }) => word));
      j += part.count;
    }
  }
  const same = parts.reduce((sum, part) => sum + (part.added || part.removed ? 0 : part.count), 0);
  return {
    similarity: left.length + right.length ? (2 * same) / (left.length + right.length) : 1,
    changes: changes.map((change) => ({
      ...change,
      type: !change.a.length ? 'added' : !change.b.length ? 'removed' : 'changed',
      before: change.a.map((word) => word.text).join(' '),
      after: change.b.map((word) => word.text).join(' '),
    })),
  };
}

const COLORS = { a: 'rgba(255, 70, 50, 0.32)', b: 'rgba(60, 170, 0, 0.32)' };

/** A page drawn with its changed words marked; the change at `active` is outlined. */
export async function drawPage(document_, index, side, changes, { maxSize = 1400, active = -1 } = {}) {
  const canvas = await renderPage(document_.doc, index, { maxSize });
  const ctx = canvas.getContext('2d');
  changes.forEach((change, n) => {
    for (const word of change[side]) {
      if (word.page !== index) continue;
      for (const { x, y, w, h } of word.boxes) {
        const rect = [x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height];
        ctx.fillStyle = COLORS[side];
        ctx.fillRect(...rect);
        if (n !== active) continue;
        ctx.strokeStyle = side === 'a' ? '#d02010' : '#2f8a00';
        ctx.lineWidth = 3;
        ctx.strokeRect(...rect);
      }
    }
  });
  return canvas;
}

/** Both pages on top of each other: what only `a` has in red, only `b` in green. Also the share of the page that differs. */
export async function overlayPages(a, b, index, { maxSize = 1400 } = {}) {
  const [left, right] = await Promise.all([a, b].map((side) => (index < side.pages ? renderPage(side.doc, index, { maxSize }) : null)));
  const { width, height } = left ?? right;
  const pixels = (source) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    if (source) ctx.drawImage(source, 0, 0, width, height);
    return { canvas, ctx, image: ctx.getImageData(0, 0, width, height) };
  };
  const one = pixels(left);
  const two = pixels(right);
  const p = one.image.data;
  const q = two.image.data;
  let different = 0;
  for (let i = 0; i < p.length; i += 4) {
    const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
    const r = 0.3 * q[i] + 0.59 * q[i + 1] + 0.11 * q[i + 2];
    const delta = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
    if (delta > 48) {
      different++;
      p.set(l < r ? [215, 40, 25] : [40, 140, 0], i);
    } else p.fill(Math.round(170 + l / 3), i, i + 3);
  }
  one.ctx.putImageData(one.image, 0, 0);
  return { canvas: one.canvas, share: different / (p.length / 4) };
}

/** The marked pages side by side in one PDF. */
export async function buildReport(a, b, changes, { onProgress } = {}) {
  const { PDFDocument } = await import('@cantoo/pdf-lib');
  const out = await PDFDocument.create();
  const total = Math.max(a.pages, b.pages);
  for (let i = 0; i < total; i++) {
    const sheet = out.addPage([842, 595]);
    for (const [document_, side, x] of [
      [a, 'a', 20],
      [b, 'b', 426],
    ]) {
      if (i >= document_.pages) continue;
      const canvas = await drawPage(document_, i, side, changes, { maxSize: 1600 });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
      const image = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const scale = Math.min(396 / image.width, 555 / image.height);
      sheet.drawImage(image, { x: x + (396 - image.width * scale) / 2, y: 575 - image.height * scale, width: image.width * scale, height: image.height * scale });
    }
    onProgress?.((i + 1) / total);
  }
  return new Blob([await out.save()], { type: 'application/pdf' });
}

/** The list of changes as CSV (with a BOM, so Excel reads the letters right). */
export function changesCsv(changes, headers) {
  const cell = (value) => {
    const text = String(value);
    // A leading = + - @ would run as a formula in a spreadsheet.
    return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  const rows = changes.map((change, i) => [i + 1, headers.types[change.type], change.pageA + 1, change.pageB + 1, change.before, change.after]);
  return `\uFEFF${[headers.columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
