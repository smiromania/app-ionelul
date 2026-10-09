/**
 * Draws parsed workbook sheets (see xlsx.js) into a PDF with pdf-lib. Each
 * sheet is laid out on A4 pages: a sheet too wide for a portrait page goes on
 * landscape pages, shrunk to fit when that costs little, otherwise split into
 * blocks of columns.
 */
import { PDFDocument, clip, degrees, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb } from '@cantoo/pdf-lib';
import { embedFonts, toRgbParts } from './fonts';

const A4 = { w: 595.3, h: 841.9 };
const MARGIN = 36;
const MIN_SCALE = 0.55;
const MAX_PAGES = 400;
const PAD = 3;
const color = (hex) => rgb(...toRgbParts(hex ?? '#000000'));
const sum = (list) => list.reduce((total, n) => total + n, 0);

function wrapLines(text, font, size, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(/(\s+)/)) {
      const candidate = current + word;
      if (current && font.widthOfTextAtSize(candidate.trimEnd(), size) > width) {
        lines.push(current.trimEnd());
        current = word.trimStart();
      } else current = candidate;
    }
    lines.push(current.trimEnd());
  }
  return lines;
}

/** Visible columns of a sheet with their widths, and the sheet's cells indexed by row. */
function prepare(sheet, fonts) {
  // A column without a set width grows to show its numbers, so they never turn into ###.
  const needed = new Map();
  for (const row of sheet.rows) {
    for (const [c, cell] of row.cells) {
      if (!cell.number || sheet.colWidths.has(c)) continue;
      const font = cell.xf?.font.bold ? fonts.bold : fonts.regular;
      needed.set(c, Math.max(needed.get(c) ?? 0, font.widthOfTextAtSize(fonts.clean(cell.text), cell.xf?.font.size ?? 11) + PAD * 2 + 2));
    }
  }
  const cols = [];
  for (let c = 0; c <= sheet.maxCol; c++) {
    if (!sheet.hiddenCols.has(c)) cols.push({ index: c, width: sheet.colWidths.get(c) ?? Math.min(240, Math.max(sheet.defaultCol, needed.get(c) ?? 0)) });
  }
  const covered = new Set();
  const spans = new Map();
  for (const m of sheet.merges) {
    spans.set(`${m.r1}:${m.c1}`, m);
    for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(`${r}:${c}`);
  }
  const rows = sheet.rows.filter((row) => !row.hidden && row.index <= sheet.maxRow);
  const widthOf = (c1, c2) => sum(cols.filter((col) => col.index >= c1 && col.index <= c2).map((col) => col.width));

  // Row heights: as set in the file, or tall enough for wrapped text.
  const lines = [];
  let previous = -1;
  for (const row of rows) {
    // Blank rows between data rows keep their place, up to a few, so a sparse sheet does not run to hundreds of pages.
    if (row.index - previous > 1) lines.push({ index: -1, row: null, height: sheet.defaultRow * Math.min(row.index - previous - 1, 5) });
    previous = row.index;
    let height = row.height ?? sheet.defaultRow;
    if (!row.custom) {
      for (const [c, cell] of row.cells) {
        if (!cell.xf?.wrap || !cell.text || sheet.hiddenCols.has(c)) continue;
        const merge = spans.get(`${row.index}:${c}`);
        const font = cell.xf.font.bold ? fonts.bold : fonts.regular;
        const size = cell.xf.font.size;
        const count = wrapLines(fonts.clean(cell.text), font, size, Math.max(10, widthOf(c, merge?.c2 ?? c) - PAD * 2)).length;
        height = Math.max(height, count * size * 1.2 + 4);
      }
    }
    lines.push({ index: row.index, row, height });
  }
  return { cols, lines, covered, spans, widthOf };
}

function drawCell(page, cell, env) {
  const { x, top, width, height, scale, pageH } = env;
  const y = pageH - top - height;
  const xf = cell.xf;
  if (xf?.fill) page.drawRectangle({ x, y, width, height, color: color(xf.fill) });
  if (cell.text) {
    const font = xf?.font.bold ? env.fonts.bold : env.fonts.regular;
    const size = (xf?.font.size ?? 11) * scale;
    let text = env.fonts.clean(cell.text);
    const align = xf?.h === 'center' || xf?.h === 'centerContinuous' ? 'center' : xf?.h === 'right' ? 'right' : xf?.h === 'left' ? 'left' : cell.number ? 'right' : cell.bool ? 'center' : 'left';
    const pad = PAD * scale;
    const indent = (xf?.indent ?? 0) * 6 * scale;
    const inner = width - pad * 2 - indent;
    // Excel shows ### for a number that does not fit its column, rather than cutting off digits.
    if (cell.number && font.widthOfTextAtSize(text, size) > inner) text = '#'.repeat(Math.max(1, Math.floor(inner / font.widthOfTextAtSize('#', size))));
    const lines = xf?.wrap ? wrapLines(text, font, size, inner) : [text.replace(/\n/g, ' ')];
    const lineH = size * 1.2;
    const block = lines.length * lineH;
    const vAlign = xf?.v === 'top' ? 'top' : xf?.v === 'center' ? 'center' : 'bottom';
    let first = vAlign === 'top' ? top + 2 * scale : vAlign === 'center' ? top + (height - block) / 2 : top + height - block - 2 * scale;
    // Text that fits nowhere else spills over empty neighbours, as in Excel.
    const spill = !xf?.wrap && !cell.number && align !== 'center' ? env.spill : 0;
    const clipX = align === 'right' ? x - spill : x;
    const clipW = width + spill;
    page.pushOperators(pushGraphicsState(), rectangle(clipX, y, clipW, height), clip(), endPath());
    for (const line of lines) {
      const w = font.widthOfTextAtSize(line, size);
      const tx = align === 'right' ? x + width - pad - w : align === 'center' ? x + (width - w) / 2 : x + pad + indent;
      const baseline = pageH - (first + size * 0.95);
      const textColor = color(xf?.font.color ?? '#000000');
      page.drawText(line, { x: tx, y: baseline, size, font, color: textColor, ...(xf?.font.italic ? { ySkew: degrees(12) } : {}) });
      if (xf?.font.underline) page.drawRectangle({ x: tx, y: baseline - size * 0.14, width: w, height: Math.max(0.4, size * 0.06), color: textColor });
      if (xf?.font.strike) page.drawRectangle({ x: tx, y: baseline + size * 0.3, width: w, height: Math.max(0.4, size * 0.06), color: textColor });
      first += lineH;
    }
    page.pushOperators(popGraphicsState());
  }
  return { x, y, width, height };
}

function drawBorders(page, box, border) {
  if (!border) return;
  const { x, y, width, height } = box;
  const edge = (side, x1, y1, x2, y2) => border[side] && page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: border[side].width, color: color(border[side].color) });
  edge('top', x, y + height, x + width, y + height);
  edge('bottom', x, y, x + width, y);
  edge('left', x, y, x, y + height);
  edge('right', x + width, y, x + width, y + height);
}

/**
 * @param {ReturnType<import('./xlsx').parseXlsx>} book
 * @param {{ gridlines?: boolean, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<{ bytes: Uint8Array, truncated: boolean }>}
 */
export async function xlsxToPdf(book, { gridlines = true, onProgress } = {}) {
  const doc = await PDFDocument.create();
  const fonts = await embedFonts(doc);
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');
  let truncated = false;

  for (const [sheetNumber, sheet] of book.sheets.entries()) {
    const { cols, lines, covered, spans, widthOf } = prepare(sheet, fonts);
    const total = sum(cols.map((col) => col.width));
    const portraitW = A4.w - MARGIN * 2;
    const landscapeW = A4.h - MARGIN * 2;
    const landscape = total > portraitW;
    const pageW = landscape ? A4.h : A4.w;
    const pageH = landscape ? A4.w : A4.h;
    const roomW = pageW - MARGIN * 2;
    let scale = 1;
    if (total > roomW) scale = total / landscapeW <= 1 / MIN_SCALE ? landscapeW / total : 1;
    scale = Math.min(1, scale);

    // Blocks of columns that fit one page width.
    const groups = [];
    let group = [];
    let used = 0;
    for (const col of cols) {
      const w = col.width * scale;
      if (group.length && used + w > roomW) {
        groups.push(group);
        group = [];
        used = 0;
      }
      group.push(col);
      used += w;
    }
    if (group.length) groups.push(group);

    for (const columns of groups) {
      const first = columns[0].index;
      const last = columns.at(-1).index;
      const xs = new Map();
      let x = MARGIN;
      for (const col of columns) {
        xs.set(col.index, x);
        x += col.width * scale;
      }

      let page = null;
      let top = 0;
      let pageNumber = 0;
      const newPage = () => {
        if (doc.getPageCount() >= MAX_PAGES) {
          truncated = true;
          return false;
        }
        page = doc.addPage([pageW, pageH]);
        top = MARGIN + 14;
        pageNumber += 1;
        const caption = `${sheet.name}${groups.length > 1 || pageNumber > 1 ? ` (${groups.indexOf(columns) + 1}.${pageNumber})` : ''}`;
        page.drawText(fonts.clean(caption), { x: MARGIN, y: pageH - MARGIN - 4, size: 8, font: fonts.regular, color: rgb(0.5, 0.5, 0.5) });
        return true;
      };
      if (!newPage()) break;

      for (const line of lines) {
        const height = line.height * scale;
        if (top + height > pageH - MARGIN && top > MARGIN + 14) if (!newPage()) break;
        const cells = line.row?.cells ?? new Map();
        for (const col of columns) {
          const key = `${line.index}:${col.index}`;
          if (covered.has(key)) continue;
          const cell = cells.get(col.index);
          const merge = spans.get(key);
          const cx = xs.get(col.index);
          let width = col.width * scale;
          let h = height;
          if (merge) {
            width = widthOf(merge.c1, Math.min(merge.c2, last)) * scale;
            h = sum(lines.filter((l) => l.index >= merge.r1 && l.index <= merge.r2).map((l) => l.height)) * scale;
          }
          if (gridlines) page.drawRectangle({ x: cx, y: pageH - top - h, width, height: h, borderColor: rgb(0.85, 0.85, 0.85), borderWidth: 0.25 });
          if (!cell) continue;
          // How far text can run past this cell: the empty cells to its right (or left, when right-aligned).
          let spill = 0;
          if (cell.text) {
            const step = cell.xf?.h === 'right' ? -1 : 1;
            for (let c = col.index + step; c >= first && c <= last; c += step) {
              if (cells.get(c)?.text || covered.has(`${line.index}:${c}`)) break;
              spill += (columns.find((k) => k.index === c)?.width ?? 0) * scale;
            }
          }
          const box = drawCell(page, cell, { x: cx, top, width, height: h, scale, pageH, fonts, spill });
          drawBorders(page, box, cell.xf?.border);
        }
        top += height;
      }
      onProgress?.(sheetNumber + 1, book.sheets.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  return { bytes: await doc.save(), truncated };
}
