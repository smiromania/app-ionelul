/**
 * PDF -> Excel. A PDF has no tables, only text at positions, so tables are
 * found from the layout: text on one line is split into cells at wide gaps,
 * runs of lines with several cells become table blocks, and the columns of a
 * block are the vertical strips of white space that stay empty down its rows.
 * Good for statements, price lists and reports; ruled boxes without gaps
 * between the words, merged cells and scans are beyond it.
 */
import { closePdf, openPdf } from './render';

const GAP = 0.9; // a gap wider than this many text heights starts a new cell

// --- Reading a page -----------------------------------------------------------------

/** Lines of cells: [{ y, size, cells: [{ text, x0, x1 }] }], top to bottom. */
async function pageLines(page) {
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1 });
  const items = content.items
    .filter((item) => item.str !== undefined && item.str.trim() !== '')
    .map((item) => {
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const size = Math.hypot(item.transform[2], item.transform[3]) || Math.abs(item.height) || 10;
      return { str: item.str, x, y, size, width: item.width };
    });
  items.sort((a, b) => a.y - b.y || a.x - b.x);

  const rows = [];
  for (const item of items) {
    const row = rows.at(-1);
    if (row && Math.abs(item.y - row.y) < Math.min(item.size, row.size) * 0.5) {
      row.items.push(item);
      row.size = Math.max(row.size, item.size);
    } else rows.push({ y: item.y, size: item.size, items: [item] });
  }

  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    const cells = [];
    for (const item of row.items) {
      const cell = cells.at(-1);
      const gap = cell ? item.x - cell.x1 : Infinity;
      if (cell && gap <= row.size * GAP) {
        cell.text += (gap > row.size * 0.15 && !/\s$/.test(cell.text) && !/^\s/.test(item.str) ? ' ' : '') + item.str;
        cell.x1 = item.x + item.width;
      } else cells.push({ text: item.str, x0: item.x, x1: item.x + item.width });
    }
    cells.forEach((cell) => (cell.text = cell.text.replace(/\s+/g, ' ').trim()));
    return { y: row.y, size: row.size, cells: cells.filter((cell) => cell.text) };
  }).filter((row) => row.cells.length);
}

// --- Finding tables -----------------------------------------------------------------

/** Column x-ranges of a block: the strips of the page that no (or almost no) row covers separate them. */
function columnsOf(lines) {
  const min = Math.floor(Math.min(...lines.flatMap((l) => l.cells.map((c) => c.x0))));
  const max = Math.ceil(Math.max(...lines.flatMap((l) => l.cells.map((c) => c.x1))));
  const coverage = new Array(max - min + 1).fill(0);
  for (const line of lines) {
    for (const cell of line.cells) {
      for (let x = Math.floor(cell.x0) - min; x <= Math.ceil(cell.x1) - min; x++) coverage[x] += 1;
    }
  }
  // A cell may span two columns (a heading over both), so a strip may be crossed by a few rows.
  const allowed = Math.floor(lines.length * 0.1);
  const columns = [];
  let start = null;
  let blank = 0;
  for (let x = 0; x < coverage.length; x++) {
    if (coverage[x] > allowed) {
      if (start === null) start = x;
      blank = 0;
    } else if (start !== null) {
      blank += 1;
      if (blank >= 3) {
        columns.push({ from: start + min, to: x - blank + min });
        start = null;
      }
    }
  }
  if (start !== null) columns.push({ from: start + min, to: coverage.length - 1 - blank + min });
  return columns;
}

function toTable(lines) {
  const columns = columnsOf(lines);
  if (columns.length < 2) return null;
  const at = (x) => {
    const index = columns.findIndex((column) => x <= column.to + 1);
    return index === -1 ? columns.length - 1 : index;
  };
  const rows = lines.map((line) => {
    const row = new Array(columns.length).fill('');
    for (const cell of line.cells) {
      const col = at(cell.x0);
      row[col] = row[col] ? `${row[col]} ${cell.text}` : cell.text;
    }
    return row;
  });
  return { type: 'table', rows };
}

/** Splits a page's lines into table blocks and text lines, in reading order. */
function toBlocks(lines) {
  const blocks = [];
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const table = toTable(run);
      if (table) blocks.push(table);
      else run.forEach((line) => blocks.push({ type: 'text', text: line.cells.map((c) => c.text).join(' ') }));
    } else run.forEach((line) => blocks.push({ type: 'text', text: line.cells.map((c) => c.text).join(' ') }));
    run = [];
  };
  lines.forEach((line, i) => {
    const multi = line.cells.length >= 2;
    // A one-cell line between two table lines is a wrapped cell or a sub-heading: it stays in the table.
    const inside = !multi && run.length && lines[i + 1]?.cells.length >= 2 && lines[i - 1]?.cells.length >= 2;
    if (multi || inside) run.push(line);
    else {
      flush();
      blocks.push({ type: 'text', text: line.cells.map((c) => c.text).join(' ') });
    }
  });
  flush();
  return blocks;
}

// --- Entry point --------------------------------------------------------------------

/**
 * @param {Uint8Array} bytes
 * @param {{ password?: string, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<{ pages: { number: number, blocks: object[] }[], hasText: boolean }>}
 */
export async function extractTables(bytes, { password, onProgress } = {}) {
  const doc = await openPdf(bytes, password);
  try {
    const pages = [];
    let hasText = false;
    for (let i = 1; i <= doc.numPages; i++) {
      const lines = await pageLines(await doc.getPage(i));
      if (lines.length) hasText = true;
      pages.push({ number: i, blocks: toBlocks(lines) });
      onProgress?.(i, doc.numPages);
      if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { pages, hasText };
  } finally {
    closePdf(doc);
  }
}
