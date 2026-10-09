/**
 * PDF -> Word. Two modes:
 *  - 'text':  editable. Text items from PDF.js are regrouped into lines and
 *             paragraphs; larger text becomes headings; bold/italic come from
 *             font names. Scanned pages (no text layer) can go through OCR.
 *  - 'image': exact look. Each page becomes a full-page picture.
 *
 * A PDF has no paragraphs, only positioned glyph runs, so 'text' rebuilds
 * structure heuristically: right for letters, reports and articles; tables
 * and multi-column layouts come out as plain paragraphs.
 */
import { buildDocx } from './docx';
import { OCR_DPI, createOcr, recognize } from './ocr';
import { closePdf, openPdf, renderPage } from './render';

const IMAGE_DPI = 150;
const MARGIN = 56.7; // 2 cm in points

const median = (values) => {
  if (!values.length) return 12;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Font style from the embedded font's PostScript name, e.g. "ABCDEF+Arial-BoldMT". */
function fontStyle(page, fontName) {
  try {
    const font = page.commonObjs.get(fontName);
    const name = `${font?.name ?? ''} ${font?.loadedName ?? ''}`;
    return { bold: Boolean(font?.bold) || /bold|black|heavy|semibold|demi/i.test(name), italic: Boolean(font?.italic) || /italic|oblique/i.test(name) };
  } catch {
    return { bold: false, italic: false };
  }
}

/** Groups a page's text items into lines of runs. */
async function pageLines(page) {
  // Fonts are only registered in commonObjs once the page's operators load.
  await page.getOperatorList();
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1 });
  const items = content.items
    .filter((item) => item.str !== undefined && item.str !== '')
    .map((item) => {
      // Text positions in viewport space (y grows downwards), so rotated
      // pages read top-to-bottom as displayed.
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const size = Math.hypot(item.transform[2], item.transform[3]) || Math.abs(item.height) || 10;
      return { str: item.str, x, y, size, width: item.width, eol: item.hasEOL, ...fontStyle(page, item.fontName) };
    });

  items.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const item of items) {
    const line = lines.at(-1);
    if (line && Math.abs(item.y - line.y) < Math.min(item.size, line.size) * 0.5) {
      line.items.push(item);
      line.size = Math.max(line.size, item.size);
    } else {
      lines.push({ y: item.y, size: item.size, items: [item] });
    }
  }

  return lines.map((line) => {
    line.items.sort((a, b) => a.x - b.x);
    const runs = [];
    let previous = null;
    for (const item of line.items) {
      let text = item.str;
      // Add the space PDFs often leave out between positioned chunks.
      if (previous && !/\s$/.test(previous.text) && !/^\s/.test(text) && item.x - previous.end > item.size * 0.2) {
        text = ` ${text}`;
      }
      const run = runs.at(-1);
      if (run && run.bold === item.bold && run.italic === item.italic) run.text += text;
      else runs.push({ text, bold: item.bold, italic: item.italic });
      previous = { text, end: item.x + item.width };
    }
    const left = line.items[0].x;
    const right = previous.end;
    return { y: line.y, size: line.size, runs, left, right, pageWidth: viewport.width };
  });
}

/** Merges consecutive lines into paragraphs and decides heading levels. */
function linesToBlocks(lines, bodySize) {
  const blocks = [];
  let current = null;
  let lastLine = null;
  for (const line of lines) {
    const text = line.runs.map((run) => run.text).join('').trim();
    if (!text) continue;
    const ratio = line.size / bodySize;
    const style = ratio >= 1.8 ? 'Heading1' : ratio >= 1.3 ? 'Heading2' : null;
    const centre = (line.left + line.right) / 2;
    const centred =
      Math.abs(centre - line.pageWidth / 2) < line.pageWidth * 0.04 && line.right - line.left < line.pageWidth * 0.6;
    const gap = lastLine ? line.y - lastLine.y : Infinity;
    const sameBlock =
      current &&
      current.style === style &&
      gap < Math.max(line.size, lastLine.size) * 1.75 &&
      Math.abs(line.size - lastLine.size) < 1.5;

    if (sameBlock) {
      const last = current.runs.at(-1);
      // Re-join words hyphenated across lines; otherwise lines meet with a space.
      if (/\p{L}-$/u.test(last.text) && /^\p{Ll}/u.test(text)) last.text = last.text.slice(0, -1);
      else last.text = last.text.replace(/\s*$/, ' ');
      current.runs.push(...line.runs.map((run, i) => (i === 0 ? { ...run, text: run.text.trimStart() } : run)));
    } else {
      current = {
        type: 'paragraph',
        style,
        align: centred ? 'center' : undefined,
        runs: line.runs.map((run) => ({ ...run, size: style ? undefined : Math.round(line.size * 2) / 2 })),
      };
      blocks.push(current);
    }
    lastLine = line;
  }
  // Body text keeps its size only when it differs noticeably from 11 pt.
  for (const block of blocks) {
    for (const run of block.runs) if (run.size && Math.abs(run.size - 11) < 1.5) delete run.size;
  }
  return blocks;
}

/**
 * @param {Uint8Array} pdfBytes  The workspace, already built (rotations applied).
 * @param {object} options
 * @param {'text'|'image'} options.mode
 * @param {boolean} options.ocr           OCR pages without a text layer ('text' mode).
 * @param {string} options.languages     For OCR: 'eng' | 'ron' | 'eng+ron'.
 * @param {string} [options.title]
 * @param {(done: number, total: number) => void} [options.onProgress]
 */
export async function pdfToWord(pdfBytes, { mode, ocr, languages, title, onProgress }) {
  const doc = await openPdf(pdfBytes);
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  const blocks = [];
  let ocrWorker = null;

  try {
    if (mode === 'image') {
      for (let i = 0; i < doc.numPages; i++) {
        onProgress?.(i, doc.numPages);
        const canvas = await renderPage(doc, i, { dpi: IMAGE_DPI });
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
        const scale = Math.min(first.width / ((canvas.width * 72) / IMAGE_DPI), first.height / ((canvas.height * 72) / IMAGE_DPI));
        if (i > 0) blocks.push({ type: 'pageBreak' });
        blocks.push({
          type: 'image',
          bytes: new Uint8Array(await blob.arrayBuffer()),
          ext: 'jpeg',
          width: ((canvas.width * 72) / IMAGE_DPI) * scale,
          height: ((canvas.height * 72) / IMAGE_DPI) * scale - 1,
        });
      }
      return buildDocx(blocks, { width: first.width, height: first.height, margin: 0 }, { title });
    }

    const pages = [];
    for (let i = 0; i < doc.numPages; i++) {
      onProgress?.(i, doc.numPages);
      const page = await doc.getPage(i + 1);
      const lines = await pageLines(page);
      if (lines.length || !ocr) {
        pages.push({ lines });
        continue;
      }
      // Scanned page: OCR it and use Tesseract's own paragraphs.
      ocrWorker ??= await createOcr(languages);
      const canvas = await renderPage(doc, i, { dpi: OCR_DPI });
      const result = await recognize(ocrWorker, canvas, { romanian: languages.includes('ron') });
      pages.push({ paragraphs: result.paragraphs });
    }

    const bodySize = median(pages.flatMap((page) => (page.lines ?? []).flatMap((line) => line.runs.map(() => line.size))));
    pages.forEach((page, i) => {
      if (i > 0) blocks.push({ type: 'pageBreak' });
      if (page.paragraphs) {
        blocks.push(...page.paragraphs.map((text) => ({ type: 'paragraph', runs: [{ text }] })));
      } else {
        blocks.push(...linesToBlocks(page.lines, bodySize));
      }
    });
    return buildDocx(blocks, { width: first.width, height: first.height, margin: MARGIN }, { title });
  } finally {
    await ocrWorker?.terminate();
    await closePdf(doc);
  }
}
