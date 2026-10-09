/**
 * Reads a .docx (Office Open XML) into a simple document: paragraphs with
 * styled runs, lists, tables and pictures, plus the page size and margins.
 * It does not try to be Word: headers, footers, text boxes, floating layout,
 * fields and tracked-change marks are skipped, and the main gaps are reported
 * as warnings.
 */
import { unzipSync } from 'fflate';
import { attr, hexColor, kid, kids, num, parseXml, readRels, walk } from './xml';

const TWIP = 20;
const EMU = 12700;
const A4 = { width: 595.3, height: 841.9, top: 72, right: 72, bottom: 72, left: 72 };
const BUILT_IN_HEADINGS = { 'heading 1': 20, 'heading 2': 16, 'heading 3': 14, 'heading 4': 12, 'heading 5': 11, 'heading 6': 11, title: 26 };
const on = (node) => node !== null && !['0', 'false', 'off', 'none'].includes((attr(node, 'val') ?? 'true').toLowerCase());

// --- Styles -----------------------------------------------------------------------

function readRunProps(rPr) {
  const out = {};
  if (!rPr) return out;
  for (const child of rPr.children) {
    const v = attr(child, 'val');
    switch (child.localName) {
      case 'b':
        out.bold = on(child);
        break;
      case 'i':
        out.italic = on(child);
        break;
      case 'strike':
      case 'dstrike':
        out.strike = on(child);
        break;
      case 'u':
        out.underline = v !== 'none';
        break;
      case 'color':
        out.color = hexColor(v) ?? (v === 'auto' ? '#000000' : undefined);
        break;
      case 'sz':
        out.size = Number(v) / 2;
        break;
      case 'vertAlign':
        out.vert = v === 'superscript' ? 'sup' : v === 'subscript' ? 'sub' : null;
        break;
      case 'caps':
      case 'smallCaps':
        out.caps = on(child);
        break;
      default:
    }
  }
  return out;
}

function readParaProps(pPr) {
  const out = {};
  if (!pPr) return out;
  const jc = attr(kid(pPr, 'jc'), 'val');
  if (jc) out.align = jc === 'both' || jc === 'distribute' ? 'justify' : jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left';
  const spacing = kid(pPr, 'spacing');
  if (spacing) {
    if (num(spacing, 'before') !== null) out.before = num(spacing, 'before') / TWIP;
    if (num(spacing, 'after') !== null) out.after = num(spacing, 'after') / TWIP;
    if (num(spacing, 'line') !== null) {
      const rule = attr(spacing, 'lineRule') ?? 'auto';
      out.line = rule === 'auto' ? { mult: num(spacing, 'line') / 240 } : { pts: num(spacing, 'line') / TWIP, exact: rule === 'exact' };
    }
  }
  const ind = kid(pPr, 'ind');
  if (ind) {
    const left = num(ind, 'left') ?? num(ind, 'start');
    if (left !== null) out.left = left / TWIP;
    if (num(ind, 'hanging') !== null) out.first = -num(ind, 'hanging') / TWIP;
    else if (num(ind, 'firstLine') !== null) out.first = num(ind, 'firstLine') / TWIP;
  }
  if (kid(pPr, 'pageBreakBefore')) out.pageBreakBefore = on(kid(pPr, 'pageBreakBefore'));
  const numPr = kid(pPr, 'numPr');
  if (numPr) out.num = { id: attr(kid(numPr, 'numId'), 'val'), level: num(kid(numPr, 'ilvl'), 'val') ?? 0 };
  return out;
}

function borderSet(node) {
  if (!node) return null;
  const set = {};
  for (const side of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']) set[side] = borderOf(node, side);
  return set;
}

function readStyles(files) {
  const root = parseXml(files, 'word/styles.xml');
  const styles = new Map();
  const defaults = { run: { size: 11, color: '#000000' }, para: { before: 0, after: 0, line: { mult: 1 } } };
  if (!root) return { styles, defaults };
  const docDefaults = kid(root, 'docDefaults');
  Object.assign(defaults.run, readRunProps(walk(docDefaults, 'rPrDefault', 'rPr')));
  Object.assign(defaults.para, readParaProps(walk(docDefaults, 'pPrDefault', 'pPr')));
  for (const style of kids(root, 'style')) {
    styles.set(attr(style, 'styleId'), {
      type: attr(style, 'type'),
      tableBorders: attr(style, 'type') === 'table' ? borderSet(walk(style, 'tblPr', 'tblBorders')) : null,
      name: (attr(kid(style, 'name'), 'val') ?? '').toLowerCase(),
      basedOn: attr(kid(style, 'basedOn'), 'val'),
      isDefault: attr(style, 'default') === '1',
      para: readParaProps(kid(style, 'pPr')),
      run: readRunProps(kid(style, 'rPr')),
    });
  }
  return { styles, defaults };
}

/** Properties of a style with everything it is based on folded in. */
function resolveStyle(ctx, id) {
  const chain = [];
  for (let current = id; current && ctx.styles.has(current) && chain.length < 12; current = ctx.styles.get(current).basedOn) chain.unshift(ctx.styles.get(current));
  const out = { para: {}, run: {} };
  for (const style of chain) {
    Object.assign(out.para, style.para);
    Object.assign(out.run, style.run);
    const heading = BUILT_IN_HEADINGS[style.name];
    if (heading && style.run.size === undefined && out.run.size === undefined) {
      out.run.size = heading;
      if (out.run.bold === undefined) out.run.bold = true;
    }
  }
  return out;
}

// --- Numbering --------------------------------------------------------------------

function readNumbering(files) {
  const root = parseXml(files, 'word/numbering.xml');
  const abstracts = new Map();
  const nums = new Map();
  if (!root) return { nums };
  for (const abs of kids(root, 'abstractNum')) {
    const levels = new Map();
    for (const lvl of kids(abs, 'lvl')) {
      levels.set(num(lvl, 'ilvl'), {
        fmt: attr(kid(lvl, 'numFmt'), 'val') ?? 'decimal',
        text: attr(kid(lvl, 'lvlText'), 'val') ?? '',
        start: num(kid(lvl, 'start'), 'val') ?? 1,
        pPr: readParaProps(kid(lvl, 'pPr')),
      });
    }
    abstracts.set(attr(abs, 'abstractNumId'), levels);
  }
  for (const n of kids(root, 'num')) nums.set(attr(n, 'numId'), abstracts.get(attr(kid(n, 'abstractNumId'), 'val')));
  return { nums };
}

const roman = (n) => {
  const map = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [value, letters] of map) while (n >= value) { out += letters; n -= value; }
  return out;
};
const letters = (n) => {
  let out = '';
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) out = String.fromCharCode(97 + ((k - 1) % 26)) + out;
  return out;
};

function formatNumber(fmt, n) {
  switch (fmt) {
    case 'lowerLetter':
      return letters(n);
    case 'upperLetter':
      return letters(n).toUpperCase();
    case 'lowerRoman':
      return roman(n);
    case 'upperRoman':
      return roman(n).toUpperCase();
    case 'decimalZero':
      return String(n).padStart(2, '0');
    default:
      return String(n);
  }
}

/** Bullet glyphs from Symbol or Wingdings are private-use characters; show a plain bullet instead. */
function bulletChar(text) {
  const code = text.codePointAt(0) ?? 0x2022;
  if (code >= 0xf000) return code === 0xf0a7 ? '▪' : '•';
  if (text === 'o') return '◦';
  if (text === '§') return '▪';
  return text || '•';
}

// --- Content ----------------------------------------------------------------------

function makeLabel(ctx, listState, numPr) {
  const levels = ctx.numbering.nums.get(numPr.id);
  const level = levels?.get(numPr.level);
  if (!level) return null;
  const counters = (listState.get(numPr.id) ?? []).slice();
  counters.length = numPr.level + 1;
  for (let i = 0; i < numPr.level; i++) counters[i] ??= levels.get(i)?.start ?? 1;
  counters[numPr.level] = counters[numPr.level] === undefined ? level.start : counters[numPr.level] + 1;
  listState.set(numPr.id, counters);
  if (level.fmt === 'bullet') return { text: bulletChar(level.text), pPr: level.pPr };
  const text = level.text.replace(/%(\d)/g, (_, d) => {
    const index = Number(d) - 1;
    return formatNumber(levels.get(index)?.fmt ?? 'decimal', counters[index] ?? levels.get(index)?.start ?? 1);
  });
  return { text, pPr: level.pPr };
}

function imageFrom(ctx, drawing) {
  const blip = drawing.getElementsByTagNameNS('*', 'blip')[0];
  const id = blip?.getAttribute('r:embed') ?? blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
  const extent = drawing.getElementsByTagNameNS('*', 'extent')[0];
  const rel = ctx.rels.get(id);
  if (!rel || !ctx.files[rel.target]) {
    ctx.warnings.add('image');
    return null;
  }
  const w = num(extent, 'cx') ? num(extent, 'cx') / EMU : 100;
  const h = num(extent, 'cy') ? num(extent, 'cy') / EMU : 100;
  return { type: 'image', path: rel.target, w, h };
}

function readRuns(ctx, node, base, runs) {
  for (const child of node.children) {
    switch (child.localName) {
      case 'r': {
        const style = { ...base, ...resolveStyle(ctx, attr(walk(child, 'rPr', 'rStyle'), 'val')).run, ...readRunProps(kid(child, 'rPr')) };
        for (const part of child.children) {
          if (part.localName === 't') runs.push({ text: part.textContent, ...style });
          else if (part.localName === 'tab') runs.push({ text: '\t', ...style });
          else if (part.localName === 'br') runs.push(attr(part, 'type') === 'page' ? { pageBreak: true } : { text: '\n', ...style });
          else if (part.localName === 'cr') runs.push({ text: '\n', ...style });
          else if (part.localName === 'noBreakHyphen') runs.push({ text: '-', ...style });
          else if (part.localName === 'sym') runs.push({ text: '•', ...style });
          else if (part.localName === 'drawing') {
            const image = imageFrom(ctx, part);
            if (image) runs.push(image);
          } else if (part.localName === 'pict' || part.localName === 'object') ctx.warnings.add('object');
          else if (part.localName === 'AlternateContent') {
            const choice = kid(part, 'Choice');
            const drawing = choice?.getElementsByTagNameNS('*', 'drawing')[0];
            if (drawing) {
              const image = imageFrom(ctx, drawing);
              if (image) runs.push(image);
            }
            if (choice?.getElementsByTagNameNS('*', 'txbxContent').length) ctx.warnings.add('textbox');
          }
        }
        break;
      }
      case 'hyperlink':
        readRuns(ctx, child, { ...base, color: base.color === '#000000' || !base.color ? '#0563c1' : base.color, underline: true }, runs);
        break;
      case 'ins':
      case 'smartTag':
      case 'sdt':
      case 'sdtContent':
      case 'fldSimple':
        readRuns(ctx, kid(child, 'sdtContent') ?? child, base, runs);
        break;
      default:
    }
  }
}

function readParagraph(ctx, p, listState) {
  const pPr = kid(p, 'pPr');
  const styleId = attr(kid(pPr, 'pStyle'), 'val') ?? [...ctx.styles].find(([, style]) => style.type === 'paragraph' && style.isDefault)?.[0];
  const resolved = resolveStyle(ctx, styleId);
  const direct = readParaProps(pPr);
  const para = { ...ctx.defaults.para, ...resolved.para, ...direct };
  const base = { ...ctx.defaults.run, ...resolved.run };
  const runs = [];
  readRuns(ctx, p, base, runs);

  let label = null;
  const numPr = direct.num ?? resolved.para.num;
  if (numPr && numPr.id && numPr.id !== '0') {
    label = makeLabel(ctx, listState, numPr);
    if (label) {
      if (direct.left === undefined && label.pPr.left !== undefined) para.left = label.pPr.left;
      if (direct.first === undefined && label.pPr.first !== undefined) para.first = label.pPr.first;
    }
  }
  return {
    type: 'p',
    runs,
    align: para.align ?? 'left',
    before: para.before ?? 0,
    after: para.after ?? 0,
    line: para.line ?? { mult: 1 },
    left: para.left ?? 0,
    first: para.first ?? 0,
    pageBreakBefore: Boolean(para.pageBreakBefore),
    label: label ? { text: label.text, ...base } : null,
    base,
  };
}

function borderOf(node, name) {
  const b = kid(node, name);
  if (!b) return undefined;
  const val = attr(b, 'val');
  if (!val || val === 'nil' || val === 'none') return null;
  return { width: Math.max(0.25, (num(b, 'sz') ?? 4) / 8), color: hexColor(attr(b, 'color')) ?? '#000000' };
}

function readTable(ctx, tbl, listState) {
  const tblPr = kid(tbl, 'tblPr');
  // Borders come from the table itself or from its style (Word's "Table Grid" lives only in the style).
  let tableBorders = borderSet(kid(tblPr, 'tblBorders'));
  for (let id = attr(kid(tblPr, 'tblStyle'), 'val'), guard = 0; !tableBorders && id && ctx.styles.has(id) && guard < 8; guard++) {
    tableBorders = ctx.styles.get(id).tableBorders;
    id = ctx.styles.get(id).basedOn;
  }
  tableBorders ??= {};
  const mar = kid(tblPr, 'tblCellMar');
  const pad = { left: (num(kid(mar, 'left'), 'w') ?? 108) / TWIP, right: (num(kid(mar, 'right'), 'w') ?? 108) / TWIP, top: (num(kid(mar, 'top'), 'w') ?? 0) / TWIP, bottom: (num(kid(mar, 'bottom'), 'w') ?? 0) / TWIP };
  const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map((col) => (num(col, 'w') ?? 0) / TWIP);
  const rows = [];
  const open = []; // per grid column: the cell a vertical merge is growing
  for (const tr of kids(tbl, 'tr')) {
    const cells = [];
    let col = 0;
    for (const tc of kids(tr, 'tc')) {
      const tcPr = kid(tc, 'tcPr');
      const span = num(kid(tcPr, 'gridSpan'), 'val') ?? 1;
      const merge = kid(tcPr, 'vMerge');
      const cellBorders = kid(tcPr, 'tcBorders');
      const fill = hexColor(attr(kid(tcPr, 'shd'), 'fill'));
      const blocks = readBlocks(ctx, tc, listState);
      if (merge && attr(merge, 'val') !== 'restart' && open[col]) {
        open[col].rowSpan += 1;
      } else {
        const cell = { col, span, rowSpan: 1, fill, blocks, borders: {}, vAlign: attr(kid(tcPr, 'vAlign'), 'val') ?? 'top' };
        for (const side of ['top', 'left', 'bottom', 'right']) cell.borders[side] = borderOf(cellBorders, side);
        cells.push(cell);
        open[col] = cell;
      }
      col += span;
    }
    rows.push({ cells, minHeight: (num(walk(tr, 'trPr', 'trHeight'), 'val') ?? 0) / TWIP, header: Boolean(walk(tr, 'trPr', 'tblHeader')) });
  }
  const colCount = Math.max(grid.length, ...rows.map((row) => row.cells.reduce((sum, cell) => Math.max(sum, cell.col + cell.span), 0)));
  while (grid.length < colCount) grid.push(grid.length ? grid.reduce((a, b) => a + b, 0) / grid.length : 100);
  return { type: 'table', grid, rows, borders: tableBorders, pad };
}

function readBlocks(ctx, container, listState) {
  const blocks = [];
  for (const child of container.children) {
    if (child.localName === 'p') {
      const para = readParagraph(ctx, child, listState);
      blocks.push(para);
      if (para.runs.some((run) => run.pageBreak)) para.hasBreak = true;
    } else if (child.localName === 'tbl') blocks.push(readTable(ctx, child, listState));
    else if (child.localName === 'sdt') blocks.push(...readBlocks(ctx, kid(child, 'sdtContent') ?? child, listState));
  }
  return blocks;
}

function readPage(body) {
  const sect = kids(body, 'sectPr').at(-1) ?? body.getElementsByTagNameNS('*', 'sectPr')[0];
  const size = kid(sect, 'pgSz');
  const margin = kid(sect, 'pgMar');
  if (!size) return { ...A4 };
  return {
    width: (num(size, 'w') ?? 11906) / TWIP,
    height: (num(size, 'h') ?? 16838) / TWIP,
    top: Math.max(18, (num(margin, 'top') ?? 1440) / TWIP),
    right: Math.max(18, (num(margin, 'right') ?? 1440) / TWIP),
    bottom: Math.max(18, (num(margin, 'bottom') ?? 1440) / TWIP),
    left: Math.max(18, (num(margin, 'left') ?? 1440) / TWIP),
  };
}

/** @param {Uint8Array} bytes */
export function parseDocx(bytes) {
  const files = unzipSync(bytes);
  const root = parseXml(files, 'word/document.xml');
  if (!root) throw new Error('Not a Word document');
  const body = kid(root, 'body');
  const { styles, defaults } = readStyles(files);
  const ctx = { files, styles, defaults, numbering: readNumbering(files), rels: readRels(files, 'word/document.xml'), warnings: new Set() };
  const blocks = readBlocks(ctx, body, new Map());
  if (!blocks.length) throw new Error('Empty document');
  for (const part of ['word/header1.xml', 'word/footer1.xml']) if (files[part]) ctx.warnings.add('headerFooter');
  return { page: readPage(body), blocks, files, warnings: [...ctx.warnings] };
}
