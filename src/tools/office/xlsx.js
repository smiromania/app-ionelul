/**
 * Reads an .xlsx (Office Open XML) into sheets of formatted cells: the text
 * Excel would show, plus fonts, fills, borders, alignment, column widths, row
 * heights and merged cells. Charts, pictures, conditional formatting and
 * formulas (cached results are used) are not drawn; the main gaps are reported
 * as warnings.
 */
import { unzipSync } from 'fflate';
import { formatCodeOf, formatNumber } from './numfmt';
import { attr, hexColor, kid, kids, num, parseXml, readRels } from './xml';

const MAX_ROWS = 20000;
const INDEXED = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
const BORDER_WIDTH = { hair: 0.25, thin: 0.5, dotted: 0.5, dashed: 0.5, dashDot: 0.5, medium: 1, mediumDashed: 1, double: 1, thick: 1.75 };

// --- Colours ----------------------------------------------------------------------

function readTheme(files) {
  const root = parseXml(files, 'xl/theme/theme1.xml');
  const scheme = root?.getElementsByTagNameNS('*', 'clrScheme')[0];
  const names = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
  return names.map((name) => {
    const node = scheme ? kid(scheme, name) : null;
    const first = node?.firstElementChild;
    return hexColor(first?.getAttribute('val') ?? first?.getAttribute('lastClr')) ?? (name === 'lt1' ? '#ffffff' : '#000000');
  });
}

function tint(hex, amount) {
  if (!amount) return hex;
  const channel = (i) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  };
  return `#${[0, 1, 2].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
}

const readColor = (node, theme) => {
  if (!node) return null;
  const rgb = attr(node, 'rgb');
  if (rgb) return hexColor(rgb.slice(-6));
  const t = num(node, 'theme');
  if (t !== null) return tint(theme[t] ?? '#000000', num(node, 'tint') ?? 0);
  const indexed = num(node, 'indexed');
  if (indexed !== null) return INDEXED[indexed] ?? (indexed === 64 ? '#000000' : null);
  return null;
};

// --- Styles -----------------------------------------------------------------------

function readStyles(files, theme) {
  const root = parseXml(files, 'xl/styles.xml');
  const custom = new Map();
  const fonts = [];
  const fills = [];
  const borders = [];
  const xfs = [];
  if (!root) return { custom, fonts, fills, borders, xfs };
  for (const fmt of kids(kid(root, 'numFmts'), 'numFmt')) custom.set(num(fmt, 'numFmtId'), attr(fmt, 'formatCode'));
  for (const font of kids(kid(root, 'fonts'), 'font')) {
    fonts.push({
      bold: Boolean(kid(font, 'b')) && attr(kid(font, 'b'), 'val') !== '0',
      italic: Boolean(kid(font, 'i')) && attr(kid(font, 'i'), 'val') !== '0',
      underline: Boolean(kid(font, 'u')) && attr(kid(font, 'u'), 'val') !== 'none',
      strike: Boolean(kid(font, 'strike')),
      size: num(kid(font, 'sz'), 'val') ?? 11,
      color: readColor(kid(font, 'color'), theme),
    });
  }
  for (const fill of kids(kid(root, 'fills'), 'fill')) {
    const pattern = kid(fill, 'patternFill');
    fills.push(pattern && attr(pattern, 'patternType') === 'solid' ? readColor(kid(pattern, 'fgColor'), theme) : null);
  }
  for (const border of kids(kid(root, 'borders'), 'border')) {
    const sides = {};
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const node = kid(border, side);
      const style = attr(node, 'style');
      sides[side] = style ? { width: BORDER_WIDTH[style] ?? 0.5, color: readColor(kid(node, 'color'), theme) ?? '#000000' } : null;
    }
    borders.push(sides);
  }
  for (const xf of kids(kid(root, 'cellXfs'), 'xf')) {
    const align = kid(xf, 'alignment');
    xfs.push({
      numFmtId: num(xf, 'numFmtId') ?? 0,
      font: fonts[num(xf, 'fontId') ?? 0] ?? fonts[0],
      fill: fills[num(xf, 'fillId') ?? 0] ?? null,
      border: borders[num(xf, 'borderId') ?? 0] ?? null,
      h: attr(align, 'horizontal'),
      v: attr(align, 'vertical'),
      wrap: attr(align, 'wrapText') === '1' || attr(align, 'wrapText') === 'true',
      indent: num(align, 'indent') ?? 0,
    });
  }
  return { custom, fonts, fills, borders, xfs };
}

// --- Cells ------------------------------------------------------------------------

function readSharedStrings(files) {
  const root = parseXml(files, 'xl/sharedStrings.xml');
  // Phonetic runs (rPh) are furigana, not part of the text.
  const textOf = (si) => (kid(si, 't') ? kid(si, 't').textContent : kids(si, 'r').map((r) => kid(r, 't')?.textContent ?? '').join(''));
  return kids(root, 'si').map(textOf);
}

function columnIndex(ref) {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? 'A';
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

const colWidthPt = (chars) => Math.round((Math.trunc(((256 * chars + Math.trunc(128 / 7)) / 256) * 7) * 0.75 + Number.EPSILON) * 100) / 100;

function readSheet(files, path, name, ctx) {
  const root = parseXml(files, path);
  if (!root) return null;
  const format = kid(root, 'sheetFormatPr');
  const defaultCol = colWidthPt(num(format, 'defaultColWidth') ?? (num(format, 'baseColWidth') ?? 8) + 0.43);
  const defaultRow = num(format, 'defaultRowHeight') ?? 15;
  const colWidths = new Map();
  const hiddenCols = new Set();
  for (const col of kids(kid(root, 'cols'), 'col')) {
    for (let i = (num(col, 'min') ?? 1) - 1; i < Math.min(num(col, 'max') ?? 1, 2000); i++) {
      colWidths.set(i, colWidthPt(num(col, 'width') ?? 8.43));
      if (attr(col, 'hidden') === '1') hiddenCols.add(i);
    }
  }

  const rows = [];
  let maxCol = -1;
  let truncated = false;
  for (const row of kids(kid(root, 'sheetData'), 'row')) {
    if (rows.length >= MAX_ROWS) {
      truncated = true;
      break;
    }
    const index = (num(row, 'r') ?? rows.length + 1) - 1;
    const hidden = attr(row, 'hidden') === '1';
    const rowXf = attr(row, 's') !== null && attr(row, 'customFormat') === '1' ? ctx.styles.xfs[num(row, 's')] : null;
    const cells = new Map();
    let nextCol = 0;
    for (const c of kids(row, 'c')) {
      const ref = attr(c, 'r');
      const col = ref ? columnIndex(ref) : nextCol;
      nextCol = col + 1;
      const xf = ctx.styles.xfs[num(c, 's') ?? 0] ?? rowXf ?? null;
      const type = attr(c, 't');
      const raw = kid(c, 'v')?.textContent ?? '';
      let text = '';
      let isNumber = false;
      if (type === 's') text = ctx.strings[Number(raw)] ?? '';
      else if (type === 'inlineStr') text = kids(kid(c, 'is'), 'r').length ? kids(kid(c, 'is'), 'r').map((r) => kid(r, 't')?.textContent ?? '').join('') : (kid(kid(c, 'is'), 't')?.textContent ?? '');
      else if (type === 'str' || type === 'e') text = raw;
      else if (type === 'b') text = raw === '1' ? 'TRUE' : 'FALSE';
      else if (raw !== '') {
        const value = Number(raw);
        if (Number.isFinite(value)) {
          isNumber = true;
          text = formatNumber(value, xf ? formatCodeOf(xf.numFmtId, ctx.styles.custom) : 'General', ctx.date1904);
        } else text = raw;
      }
      const visible = text !== '' || xf?.fill || xf?.border;
      if (!visible) continue;
      cells.set(col, { text, number: isNumber, bool: type === 'b' || type === 'e', xf });
      if (text !== '' || xf?.fill) maxCol = Math.max(maxCol, col);
    }
    rows.push({ index, hidden, height: attr(row, 'customHeight') === '1' || attr(row, 'ht') ? num(row, 'ht') : null, custom: attr(row, 'customHeight') === '1', cells });
  }

  const merges = kids(kid(root, 'mergeCells'), 'mergeCell').map((merge) => {
    const [a, b = a] = attr(merge, 'ref').split(':');
    return { r1: Number(/\d+/.exec(a)[0]) - 1, c1: columnIndex(a), r2: Number(/\d+/.exec(b)[0]) - 1, c2: columnIndex(b) };
  });
  for (const merge of merges) maxCol = Math.max(maxCol, merge.c2);
  const used = rows.filter((row) => !row.hidden && [...row.cells.values()].some((cell) => cell.text !== '' || cell.xf?.fill));
  if (!used.length) return null;
  return { name, rows, defaultCol, defaultRow, colWidths, hiddenCols, merges, maxCol, maxRow: Math.max(...used.map((r) => r.index)), truncated };
}

/** @param {Uint8Array} bytes */
export function parseXlsx(bytes) {
  const files = unzipSync(bytes);
  const workbook = parseXml(files, 'xl/workbook.xml');
  if (!workbook) throw new Error('Not an Excel workbook');
  const rels = readRels(files, 'xl/workbook.xml');
  const theme = readTheme(files);
  const ctx = { styles: readStyles(files, theme), strings: readSharedStrings(files), date1904: attr(kid(workbook, 'workbookPr'), 'date1904') === '1' };
  const warnings = new Set();
  const sheets = [];
  for (const sheet of kids(kid(workbook, 'sheets'), 'sheet')) {
    if (['hidden', 'veryHidden'].includes(attr(sheet, 'state'))) continue;
    const rel = rels.get(sheet.getAttribute('r:id') ?? sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
    if (rel?.type !== 'worksheet') continue;
    const parsed = readSheet(files, rel.target, attr(sheet, 'name'), ctx);
    if (parsed) {
      sheets.push(parsed);
      if (parsed.truncated) warnings.add('truncated');
    }
  }
  if (Object.keys(files).some((path) => path.startsWith('xl/charts/'))) warnings.add('chart');
  if (Object.keys(files).some((path) => path.startsWith('xl/media/') || path.startsWith('xl/drawings/'))) warnings.add('drawings');
  if (!sheets.length) throw new Error('No data');
  return { sheets, warnings: [...warnings] };
}
