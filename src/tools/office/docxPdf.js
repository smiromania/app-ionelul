/**
 * Draws a parsed Word document (see docx.js) into a PDF with pdf-lib: it flows
 * paragraphs, lists, tables and pictures onto pages of the document's own size.
 */
import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import { embedFonts, toRgbParts } from './fonts';

const color = (hex) => rgb(...toRgbParts(hex ?? '#000000'));
const sum = (list) => list.reduce((total, n) => total + n, 0);
const NATURAL = 1.2;
const TAB = 36;

// --- Pictures ---------------------------------------------------------------------

async function toPng(bytes) {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

async function embedPicture(doc, bytes, path) {
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  try {
    if (isPng) return await doc.embedPng(bytes);
    if (isJpg) return await doc.embedJpg(bytes);
    if (/\.(gif|webp|bmp|avif)$/i.test(path)) return await doc.embedPng(await toPng(bytes));
  } catch {
    // Falls through to a placeholder.
  }
  return null;
}

function collectImages(blocks, out = new Set()) {
  for (const block of blocks) {
    if (block.type === 'p') block.runs.forEach((run) => run.type === 'image' && out.add(run.path));
    else for (const row of block.rows) for (const cell of row.cells) collectImages(cell.blocks, out);
  }
  return out;
}

// --- Layout -----------------------------------------------------------------------

const fontFor = (fonts, run) => (run.bold ? fonts.bold : fonts.regular);

function textSize(run) {
  return run.vert ? run.size * 0.65 : run.size;
}

/** Splits a paragraph into lines that fit `width`; returns atoms (gaps, lines, pictures, page breaks). */
function layoutParagraph(p, width, env) {
  const { fonts } = env;
  const atoms = [];
  const baseSize = p.base.size ?? 11;
  // A list label hangs left of the text; the text never starts closer than a gap after it.
  const labelX = Math.max(0, p.left + p.first);
  const labelWidth = p.label ? fontFor(fonts, p.label).widthOfTextAtSize(fonts.clean(p.label.text), p.label.size ?? baseSize) : 0;
  const indent = p.label ? Math.max(Math.max(0, p.left), labelX + labelWidth + 6) : Math.max(0, p.left);
  const firstIndent = p.label ? indent : Math.max(0, p.left + p.first);
  const naturalOf = (size) => size * NATURAL;
  const lineHeightOf = (size) => (p.line.pts ? (p.line.exact ? p.line.pts : Math.max(p.line.pts, naturalOf(size))) : naturalOf(size) * (p.line.mult ?? 1));

  if (p.pageBreakBefore) atoms.push({ kind: 'break' });
  if (p.before) atoms.push({ kind: 'gap', height: p.before });

  let line = null;
  let lines = [];
  const startLine = () => {
    const first = lines.length === 0;
    const x = first ? firstIndent : indent;
    line = { kind: 'line', x, available: Math.max(10, width - x), items: [], used: 0, size: 0, align: p.align, end: false };
  };
  const finish = (end) => {
    if (!line) return;
    while (line.items.length && line.items.at(-1).space) line.used -= line.items.pop().width;
    line.size ||= baseSize;
    line.height = lineHeightOf(line.size);
    line.end = end;
    lines.push(line);
    line = null;
  };
  const flushLines = () => {
    lines.forEach((l, i) => {
      if (i === 0 && p.label) {
        l.label = p.label;
        l.labelX = labelX;
      }
      atoms.push(l);
    });
    lines = [];
  };

  for (const run of p.runs) {
    if (run.pageBreak) {
      if (line) finish(true);
      flushLines();
      atoms.push({ kind: 'break' });
      continue;
    }
    if (run.type === 'image') {
      if (line) finish(true);
      flushLines();
      const picture = env.images.get(run.path);
      const room = Math.max(20, width - indent);
      const scale = Math.min(1, room / run.w);
      const w = run.w * scale;
      const h = run.h * scale;
      const offset = p.align === 'center' ? (room - w) / 2 : p.align === 'right' ? room - w : 0;
      atoms.push({ kind: 'image', x: indent + offset, width: w, height: h, picture });
      continue;
    }
    const size = textSize(run);
    const font = fontFor(fonts, run);
    const text = fonts.clean(run.caps ? run.text.toUpperCase() : run.text);
    for (const token of text.match(/\n|\t|[^\S\n\t]+|[^\s]+/g) ?? []) {
      if (!line) startLine();
      if (token === '\n') {
        line.size = Math.max(line.size, size);
        finish(true);
        continue;
      }
      let item;
      if (token === '\t') {
        const stop = Math.ceil((line.x + line.used + 1) / TAB) * TAB;
        item = { text: '', width: stop - (line.x + line.used), space: true, size, font, run };
      } else {
        item = { text: token, width: font.widthOfTextAtSize(token, size), space: /^\s+$/.test(token), size, font, run };
      }
      if (!item.space && line.used + item.width > line.available && line.items.some((it) => !it.space)) {
        finish(false);
        startLine();
      }
      // A word wider than the line is broken by characters.
      while (!item.space && item.width > line.available && item.text.length > 1) {
        let cut = item.text.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(item.text.slice(0, cut), size) > line.available) cut--;
        const head = item.text.slice(0, cut);
        line.items.push({ ...item, text: head, width: font.widthOfTextAtSize(head, size) });
        line.size = Math.max(line.size, size);
        finish(false);
        startLine();
        const rest = item.text.slice(cut);
        item = { ...item, text: rest, width: font.widthOfTextAtSize(rest, size) };
      }
      if (line.items.length === 0 && item.space && lines.length > 0) continue;
      line.items.push(item);
      line.used += item.width;
      line.size = Math.max(line.size, size);
    }
  }
  if (line || lines.length === 0) {
    if (!line) startLine();
    finish(true);
  }
  flushLines();
  if (p.after) atoms.push({ kind: 'gap', height: p.after });
  return atoms;
}

function cellEdges(table, rows, row, cell) {
  const lastRow = rows.indexOf(row) + cell.rowSpan - 1 >= rows.length - 1;
  const lastCol = cell.col + cell.span >= table.grid.length;
  const pick = (own, fallback) => (own !== undefined ? own : fallback ?? null);
  return {
    top: pick(cell.borders.top, rows.indexOf(row) === 0 ? table.borders.top : table.borders.insideH),
    left: pick(cell.borders.left, cell.col === 0 ? table.borders.left : table.borders.insideV),
    bottom: pick(cell.borders.bottom, lastRow ? table.borders.bottom : table.borders.insideH),
    right: pick(cell.borders.right, lastCol ? table.borders.right : table.borders.insideV),
  };
}

function layoutTable(table, width, env) {
  const total = sum(table.grid) || 1;
  const scale = total > width ? width / total : 1;
  const grid = table.grid.map((w) => (w || total / table.grid.length) * scale);
  const xs = grid.map((_, i) => sum(grid.slice(0, i)));
  const { pad } = table;

  const laid = table.rows.map((row) =>
    row.cells.map((cell) => {
      const w = sum(grid.slice(cell.col, cell.col + cell.span));
      const atoms = layoutBlocks(cell.blocks, Math.max(10, w - pad.left - pad.right), env);
      return { cell, x: xs[cell.col], w, atoms, content: sum(atoms.map((a) => a.height)) };
    }),
  );
  const heights = table.rows.map((row, i) => Math.max(row.minHeight, ...laid[i].filter((c) => c.cell.rowSpan === 1).map((c) => c.content + pad.top + pad.bottom), 0));
  laid.forEach((cells, i) => {
    for (const c of cells) {
      if (c.cell.rowSpan > 1) {
        const end = Math.min(heights.length - 1, i + c.cell.rowSpan - 1);
        const have = sum(heights.slice(i, end + 1));
        const need = c.content + pad.top + pad.bottom;
        if (need > have) heights[end] += need - have;
      }
    }
  });

  // Rows joined by a vertical merge move across pages together.
  const atoms = [];
  let i = 0;
  while (i < table.rows.length) {
    let end = i;
    for (let k = i; k <= end; k++) for (const c of laid[k]) end = Math.max(end, Math.min(heights.length - 1, k + c.cell.rowSpan - 1));
    const rowsInGroup = [];
    let top = 0;
    for (let k = i; k <= end; k++) {
      rowsInGroup.push({
        top,
        height: heights[k],
        cells: laid[k].map((c) => ({
          x: c.x,
          w: c.w,
          h: sum(heights.slice(k, Math.min(heights.length, k + c.cell.rowSpan))),
          fill: c.cell.fill,
          vAlign: c.cell.vAlign,
          atoms: c.atoms,
          content: c.content,
          edges: cellEdges(table, table.rows, table.rows[k], c.cell),
        })),
      });
      top += heights[k];
    }
    atoms.push({ kind: 'rows', height: top, rows: rowsInGroup, pad });
    i = end + 1;
  }
  return atoms;
}

/** Atoms for a list of blocks, laid out for a column `width` wide. */
function layoutBlocks(blocks, width, env) {
  const atoms = [];
  for (const block of blocks) atoms.push(...(block.type === 'p' ? layoutParagraph(block, width, env) : layoutTable(block, width, env)));
  return atoms;
}

// --- Drawing ----------------------------------------------------------------------

function drawLine(page, atom, left, top, pageH, fonts) {
  const natural = atom.size * NATURAL;
  const baseline = pageH - (top + (atom.height - natural) + atom.size * 0.95);
  const spaces = atom.items.filter((it) => it.space).length;
  const extra = atom.align === 'justify' && !atom.end && spaces ? Math.max(0, atom.available - atom.used) / spaces : 0;
  const lead = atom.align === 'center' ? (atom.available - atom.used) / 2 : atom.align === 'right' ? atom.available - atom.used : 0;
  let x = left + atom.x + Math.max(0, lead);

  if (atom.label) {
    const font = fontFor(fonts, atom.label);
    const text = fonts.clean(atom.label.text);
    page.drawText(text, { x: left + atom.labelX, y: baseline, size: atom.label.size, font, color: color(atom.label.color) });
  }
  for (const item of atom.items) {
    const width = item.width + (item.space ? extra : 0);
    if (item.text && !item.space) {
      const raise = item.run.vert === 'sup' ? item.size * 0.55 : item.run.vert === 'sub' ? -item.size * 0.2 : 0;
      page.drawText(item.text, { x, y: baseline + raise, size: item.size, font: item.font, color: color(item.run.color) });
      if (item.run.underline) page.drawRectangle({ x, y: baseline - item.size * 0.14 + raise, width: item.width, height: Math.max(0.4, item.size * 0.06), color: color(item.run.color) });
      if (item.run.strike) page.drawRectangle({ x, y: baseline + item.size * 0.28 + raise, width: item.width, height: Math.max(0.4, item.size * 0.06), color: color(item.run.color) });
    }
    x += width;
  }
}

function drawBorder(page, edge, x1, y1, x2, y2) {
  if (edge) page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: edge.width, color: color(edge.color) });
}

function drawAtom(page, atom, left, top, pageH, env) {
  if (atom.kind === 'line') drawLine(page, atom, left, top, pageH, env.fonts);
  else if (atom.kind === 'image') {
    if (atom.picture) page.drawImage(atom.picture, { x: left + atom.x, y: pageH - top - atom.height, width: atom.width, height: atom.height });
    else page.drawRectangle({ x: left + atom.x, y: pageH - top - atom.height, width: atom.width, height: atom.height, color: rgb(0.94, 0.94, 0.94) });
  } else if (atom.kind === 'rows') {
    for (const row of atom.rows) {
      for (const cell of row.cells) {
        const x = left + cell.x;
        const y = pageH - (top + row.top + cell.h);
        if (cell.fill) page.drawRectangle({ x, y, width: cell.w, height: cell.h, color: color(cell.fill) });
        const free = cell.h - atom.pad.top - atom.pad.bottom - cell.content;
        let offset = cell.vAlign === 'center' ? free / 2 : cell.vAlign === 'bottom' ? free : 0;
        let inner = top + row.top + atom.pad.top + Math.max(0, offset);
        for (const sub of cell.atoms) {
          if (sub.kind !== 'gap') drawAtom(page, sub, x + atom.pad.left, inner, pageH, env);
          inner += sub.height;
        }
        const { edges } = cell;
        drawBorder(page, edges.top, x, y + cell.h, x + cell.w, y + cell.h);
        drawBorder(page, edges.bottom, x, y, x + cell.w, y);
        drawBorder(page, edges.left, x, y, x, y + cell.h);
        drawBorder(page, edges.right, x + cell.w, y, x + cell.w, y + cell.h);
      }
    }
  }
}

// --- Document ---------------------------------------------------------------------

/**
 * @param {ReturnType<import('./docx').parseDocx>} docx
 * @param {{ pageNumbers?: boolean, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function docxToPdf(docx, { pageNumbers = false, onProgress } = {}) {
  const doc = await PDFDocument.create();
  const fonts = await embedFonts(doc);
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');

  const images = new Map();
  for (const path of collectImages(docx.blocks)) images.set(path, await embedPicture(doc, docx.files[path], path));
  const env = { fonts, images };

  const { page: size } = docx;
  const contentW = Math.max(50, size.width - size.left - size.right);
  const contentH = Math.max(50, size.height - size.top - size.bottom);
  const atoms = layoutBlocks(docx.blocks, contentW, env);

  const pages = [];
  const newPage = () => {
    pages.push(doc.addPage([size.width, size.height]));
    return pages.at(-1);
  };
  let page = newPage();
  let y = 0;
  let count = 0;
  for (const atom of atoms) {
    if (atom.kind === 'break') {
      if (y > 0) {
        page = newPage();
        y = 0;
      }
      continue;
    }
    if (atom.kind === 'gap') {
      if (y > 0) y += atom.height;
      continue;
    }
    if (y > 0 && y + atom.height > contentH) {
      page = newPage();
      y = 0;
    }
    drawAtom(page, atom, size.left, size.top + y, size.height, env);
    y += atom.height;
    if (++count % 40 === 0) {
      onProgress?.(pages.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (pageNumbers) {
    pages.forEach((p, i) => {
      const label = String(i + 1);
      const w = fonts.regular.widthOfTextAtSize(label, 9);
      p.drawText(label, { x: (size.width - w) / 2, y: Math.max(10, size.bottom / 2 - 4), size: 9, font: fonts.regular, color: rgb(0.45, 0.45, 0.45) });
    });
  }
  onProgress?.(pages.length);
  return doc.save();
}
