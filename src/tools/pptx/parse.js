/**
 * Reads a .pptx (Office Open XML in a zip) into drawing instructions: for each
 * slide, a list of shapes, pictures and tables with their position in points,
 * fills, lines and fully resolved text (sizes, colours and indents inherited
 * from the layout, master and theme). It does not try to be PowerPoint:
 * charts, SmartArt, effects, animations and custom shapes are skipped or
 * approximated, and reported as warnings.
 */
import { strFromU8, unzipSync } from 'fflate';

const EMU = 12700; // EMU per point

// --- XML helpers ----------------------------------------------------------------

const parseXml = (files, path) => {
  const bytes = files[path];
  if (!bytes) return null;
  return new DOMParser().parseFromString(strFromU8(bytes), 'application/xml').documentElement;
};

/** Direct children called `name` (ignoring the namespace prefix). */
const kids = (node, name) => (node ? [...node.children].filter((child) => child.localName === name) : []);
const kid = (node, name) => kids(node, name)[0] ?? null;
/** Walks a path of child names. */
const walk = (node, ...names) => names.reduce((current, name) => (current ? kid(current, name) : null), node);
const attr = (node, name) => node?.getAttribute(name) ?? null;
const num = (node, name) => {
  const value = attr(node, name);
  return value === null || value === '' ? null : Number(value);
};

function resolvePath(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function readRels(files, partPath) {
  const dir = partPath.split('/').slice(0, -1).join('/');
  const name = partPath.split('/').pop();
  const root = parseXml(files, `${dir}/_rels/${name}.rels`);
  const rels = new Map();
  for (const rel of kids(root, 'Relationship')) {
    const external = attr(rel, 'TargetMode') === 'External';
    rels.set(attr(rel, 'Id'), { type: attr(rel, 'Type')?.split('/').pop(), target: external ? null : resolvePath(partPath, attr(rel, 'Target')) });
  }
  return rels;
}

// --- Colours ----------------------------------------------------------------------

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

function applyModifiers(hex, node) {
  let r = parseInt(hex.slice(1, 3), 16);
  let g = parseInt(hex.slice(3, 5), 16);
  let b = parseInt(hex.slice(5, 7), 16);
  let alpha = 1;
  for (const mod of node.children) {
    const value = (num(mod, 'val') ?? 0) / 100000;
    const name = mod.localName;
    if (name === 'lumMod' || name === 'lumOff') {
      const [h, s, l] = rgbToHsl(r, g, b);
      const next = name === 'lumMod' ? l * value : l + value;
      [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, next)));
    } else if (name === 'tint') {
      [r, g, b] = [r, g, b].map((c) => c + (255 - c) * (1 - value));
    } else if (name === 'shade') {
      [r, g, b] = [r, g, b].map((c) => c * value);
    } else if (name === 'alpha') {
      alpha = value;
    }
  }
  return { color: `#${hex2(r)}${hex2(g)}${hex2(b)}`, alpha };
}

/** { color: '#rrggbb', alpha } for a fill / colour parent element, or null. */
function readColor(parent, theme, phColor) {
  const node = parent && [...parent.children].find((child) => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr'].includes(child.localName));
  if (!node) return null;
  let hex;
  if (node.localName === 'srgbClr') hex = `#${attr(node, 'val')}`;
  else if (node.localName === 'sysClr') hex = `#${attr(node, 'lastClr') ?? '000000'}`;
  else if (node.localName === 'prstClr') hex = attr(node, 'val') === 'white' ? '#ffffff' : '#000000';
  else {
    const name = attr(node, 'val');
    if (name === 'phClr') hex = phColor ?? '#000000';
    else hex = theme.colors[theme.map[name] ?? name] ?? '#000000';
  }
  return applyModifiers(hex, node);
}

/** The colour of a spPr / rPr style fill: solidFill (or the first stop of a gradient). */
function readFill(props, theme, phColor) {
  if (!props) return undefined;
  if (kid(props, 'noFill')) return null;
  const solid = kid(props, 'solidFill');
  if (solid) return readColor(solid, theme, phColor);
  const grad = kid(props, 'gradFill');
  if (grad) return readColor(kid(kid(grad, 'gsLst'), 'gs'), theme, phColor);
  return undefined;
}

// --- Theme, master, layout --------------------------------------------------------

function readTheme(files, path) {
  const root = parseXml(files, path);
  const scheme = walk(root, 'themeElements', 'clrScheme');
  const colors = {};
  for (const node of scheme?.children ?? []) {
    const inner = node.firstElementChild;
    colors[node.localName] = inner?.localName === 'sysClr' ? `#${attr(inner, 'lastClr') ?? '000000'}` : `#${attr(inner, 'val') ?? '000000'}`;
  }
  return colors;
}

const DEFAULT_MAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

function loadMaster(files, path, cache) {
  if (cache.has(path)) return cache.get(path);
  const root = parseXml(files, path);
  const rels = readRels(files, path);
  const themePath = [...rels.values()].find((rel) => rel.type === 'theme')?.target;
  const theme = { colors: themePath ? readTheme(files, themePath) : {}, map: { ...DEFAULT_MAP } };
  const clrMap = kid(root, 'clrMap');
  if (clrMap) for (const { name, value } of clrMap.attributes) theme.map[name] = value;
  const master = {
    root,
    path,
    rels,
    theme,
    tree: walk(root, 'cSld', 'spTree'),
    txStyles: kid(root, 'txStyles'),
  };
  cache.set(path, master);
  return master;
}

// --- Geometry ---------------------------------------------------------------------

function readXfrm(props) {
  const xfrm = kid(props, 'xfrm') ?? (props && props.localName === 'xfrm' ? props : null);
  if (!xfrm) return null;
  const off = kid(xfrm, 'off');
  const ext = kid(xfrm, 'ext');
  if (!off || !ext) return null;
  const chOff = kid(xfrm, 'chOff');
  const chExt = kid(xfrm, 'chExt');
  return {
    x: num(off, 'x'),
    y: num(off, 'y'),
    w: num(ext, 'cx'),
    h: num(ext, 'cy'),
    rot: (num(xfrm, 'rot') ?? 0) / 60000,
    flipH: attr(xfrm, 'flipH') === '1',
    flipV: attr(xfrm, 'flipV') === '1',
    chOff: chOff ? { x: num(chOff, 'x'), y: num(chOff, 'y') } : null,
    chExt: chExt ? { w: num(chExt, 'cx'), h: num(chExt, 'cy') } : null,
  };
}

const IDENTITY = { sx: 1, sy: 1, tx: 0, ty: 0 };

/** A shape's frame in slide points, after the groups it sits in. */
function place(frame, group) {
  return {
    x: ((frame.x * group.sx + group.tx) / EMU),
    y: ((frame.y * group.sy + group.ty) / EMU),
    w: (frame.w * group.sx) / EMU,
    h: (frame.h * group.sy) / EMU,
    rot: frame.rot,
    flipH: frame.flipH,
    flipV: frame.flipV,
  };
}

function childGroup(frame, group) {
  const scaleX = frame.chExt?.w ? frame.w / frame.chExt.w : 1;
  const scaleY = frame.chExt?.h ? frame.h / frame.chExt.h : 1;
  const chOff = frame.chOff ?? { x: 0, y: 0 };
  return {
    sx: group.sx * scaleX,
    sy: group.sy * scaleY,
    tx: group.sx * (frame.x - chOff.x * scaleX) + group.tx,
    ty: group.sy * (frame.y - chOff.y * scaleY) + group.ty,
  };
}

// --- Placeholders -----------------------------------------------------------------

const phOf = (shape) => {
  const ph = walk(shape, 'nvSpPr', 'nvPr', 'ph') ?? walk(shape, 'nvPicPr', 'nvPr', 'ph') ?? walk(shape, 'nvGraphicFramePr', 'nvPr', 'ph');
  return ph ? { type: attr(ph, 'type') ?? 'body', idx: attr(ph, 'idx') } : null;
};

const family = (type) => (type === 'title' || type === 'ctrTitle' ? 'title' : ['dt', 'ftr', 'sldNum'].includes(type) ? type : 'body');

function findPlaceholder(tree, ph, isMaster) {
  if (!tree || !ph) return null;
  const shapes = kids(tree, 'sp').concat(kids(tree, 'pic'), kids(tree, 'graphicFrame'));
  const candidates = shapes.map((shape) => ({ shape, ph: phOf(shape) })).filter((item) => item.ph);
  if (!isMaster && ph.idx !== null) {
    const byIdx = candidates.find((item) => item.ph.idx === ph.idx);
    if (byIdx) return byIdx.shape;
  }
  return candidates.find((item) => family(item.ph.type) === family(ph.type))?.shape ?? null;
}

// --- Text -------------------------------------------------------------------------

const LEVEL_NAMES = Array.from({ length: 9 }, (_, i) => `lvl${i + 1}pPr`);

/** Folds one lvlNpPr (or pPr) element into the accumulated paragraph properties. */
function mergeLevel(acc, node, theme, phColor) {
  if (!node) return acc;
  for (const name of ['marL', 'indent']) if (num(node, name) !== null) acc[name] = num(node, name);
  if (attr(node, 'algn')) acc.algn = attr(node, 'algn');
  const spcBef = kid(node, 'spcBef');
  if (spcBef) acc.spcBef = kid(spcBef, 'spcPts') ? { pts: num(kid(spcBef, 'spcPts'), 'val') / 100 } : kid(spcBef, 'spcPct') ? { pct: num(kid(spcBef, 'spcPct'), 'val') / 100000 } : acc.spcBef;
  const lnSpc = kid(node, 'lnSpc');
  if (lnSpc) acc.lnSpc = kid(lnSpc, 'spcPct') ? { pct: num(kid(lnSpc, 'spcPct'), 'val') / 100000 } : kid(lnSpc, 'spcPts') ? { pts: num(kid(lnSpc, 'spcPts'), 'val') / 100 } : acc.lnSpc;
  if (kid(node, 'buNone')) acc.bullet = null;
  const char = kid(node, 'buChar');
  if (char) acc.bullet = { char: attr(char, 'char') ?? '•' };
  if (kid(node, 'buAutoNum')) acc.bullet = { auto: true };
  mergeRun(acc.run, kid(node, 'defRPr'), theme, phColor);
  return acc;
}

function mergeRun(run, node, theme, phColor) {
  if (!node) return run;
  if (num(node, 'sz') !== null) run.size = num(node, 'sz') / 100;
  if (attr(node, 'b') !== null) run.bold = attr(node, 'b') === '1' || attr(node, 'b') === 'true';
  if (attr(node, 'i') !== null) run.italic = attr(node, 'i') === '1' || attr(node, 'i') === 'true';
  const fill = readFill(node, theme, phColor);
  if (fill) run.color = fill;
  return run;
}

/** Paragraphs of a txBody with every inherited property applied. */
function readText(txBody, ctx) {
  const { theme, styleNodes, defaultColor, slideNumber, warn } = ctx;
  const paragraphs = [];
  const counters = [];
  for (const p of kids(txBody, 'p')) {
    const pPr = kid(p, 'pPr');
    const level = Math.min(8, num(pPr, 'lvl') ?? 0);
    const props = { run: { size: 18, bold: false, italic: false, color: defaultColor ?? { color: '#000000', alpha: 1 } }, bullet: null };
    for (const styleNode of styleNodes) mergeLevel(props, kid(styleNode, LEVEL_NAMES[level]), theme);
    mergeLevel(props, pPr, theme);

    const runs = [];
    for (const node of p.children) {
      if (node.localName === 'br') {
        runs.push({ text: '\n', ...props.run });
        continue;
      }
      if (node.localName !== 'r' && node.localName !== 'fld') continue;
      const style = { ...props.run };
      mergeRun(style, kid(node, 'rPr'), theme);
      let text = kid(node, 't')?.textContent ?? '';
      if (node.localName === 'fld') {
        if (/slidenum/i.test(attr(node, 'type') ?? '')) text = String(slideNumber);
        else if (!text) continue;
      }
      if (text) runs.push({ text, ...style });
    }

    let bullet = props.bullet;
    if (bullet?.auto) {
      counters[level] = (counters[level] ?? 0) + 1;
      counters.length = level + 1;
      bullet = { char: `${counters[level]}.` };
    } else {
      counters.length = 0;
    }
    if (!runs.length && !paragraphs.length && !kids(p, 'endParaRPr').length) continue;
    const fallbackSize = runs.find((run) => run.text.trim())?.size ?? props.run.size;
    paragraphs.push({
      runs,
      level,
      algn: props.algn ?? 'l',
      marL: (props.marL ?? 0) / EMU,
      indent: (props.indent ?? 0) / EMU,
      bullet: runs.some((run) => run.text.trim()) ? bullet : null,
      bulletColor: runs[0]?.color ?? props.run.color,
      size: fallbackSize,
      spcBef: props.spcBef ?? null,
      lnSpc: props.lnSpc ?? null,
    });
  }
  if (paragraphs.some((para) => para.runs.some((run) => run.text.trim()))) {
    if (kids(txBody, 'p').some((p) => kid(p, 'pPr') && kid(kid(p, 'pPr'), 'buBlip'))) warn('bullets');
    return paragraphs;
  }
  return null;
}

const INSET = { l: 91440, t: 45720, r: 91440, b: 45720 };

function readBodyPr(nodes) {
  const pick = (name) => nodes.map((node) => attr(node, name)).find((value) => value !== null);
  const fit = nodes.map((node) => kid(node, 'normAutofit')).find(Boolean);
  return {
    anchor: pick('anchor') ?? 't',
    l: (pick('lIns') !== undefined ? Number(pick('lIns')) : INSET.l) / EMU,
    t: (pick('tIns') !== undefined ? Number(pick('tIns')) : INSET.t) / EMU,
    r: (pick('rIns') !== undefined ? Number(pick('rIns')) : INSET.r) / EMU,
    b: (pick('bIns') !== undefined ? Number(pick('bIns')) : INSET.b) / EMU,
    wrap: pick('wrap') !== 'none',
    fontScale: fit ? (num(fit, 'fontScale') ?? 100000) / 100000 : 1,
    vertical: Boolean(pick('vert') && pick('vert') !== 'horz'),
  };
}

// --- Shapes -----------------------------------------------------------------------

const PRESET_KINDS = new Set(['rect', 'roundRect', 'ellipse', 'triangle', 'diamond', 'line', 'straightConnector1', 'flowChartProcess', 'flowChartTerminator']);

/**
 * Turns one spTree into drawing items.
 * @param {Element} tree
 * @param {object} scope  { master, layout, theme, group, slideNumber, isMaster, onlyDecor, warn, files, rels, partPath }
 */
function readTree(tree, scope, out) {
  for (const node of tree?.children ?? []) {
    const name = node.localName;
    if (name === 'grpSp') {
      const frame = readXfrm(kid(node, 'grpSpPr'));
      const group = frame ? childGroup(frame, scope.group) : scope.group;
      readTree(node, { ...scope, group }, out);
      continue;
    }
    if (!['sp', 'pic', 'cxnSp', 'graphicFrame'].includes(name)) continue;
    const ph = phOf(node);
    // Layouts and the master contribute only their decorations; their placeholders are templates.
    if (scope.decorOnly && ph) continue;
    const item = readShape(node, name, ph, scope);
    if (item) out.push(item);
  }
}

function styleColor(shape, which, theme) {
  const ref = walk(shape, 'style', which);
  if (!ref) return null;
  const idx = num(ref, 'idx');
  const color = readColor(ref, theme);
  return { idx, color };
}

function readShape(node, name, ph, scope) {
  const { theme } = scope;
  const spPr = kid(node, name === 'pic' ? 'spPr' : name === 'graphicFrame' ? null : 'spPr');
  let frame = name === 'graphicFrame' ? readXfrm(kid(node, 'xfrm')) : readXfrm(spPr);

  // Placeholders without their own position take it from the layout, then the master.
  let layoutShape = null;
  let masterShape = null;
  if (ph) {
    layoutShape = findPlaceholder(scope.layout?.tree, ph, false);
    masterShape = findPlaceholder(scope.master?.tree, ph, true);
    if (!frame) {
      for (const source of [layoutShape, masterShape]) {
        const found = source && readXfrm(kid(source, 'spPr') ?? kid(source, 'xfrm'));
        if (found) {
          frame = found;
          break;
        }
      }
    }
  }
  if (!frame) return null;
  const box = place(frame, scope.group);
  const item = { x: box.x, y: box.y, w: box.w, h: box.h, rot: box.rot, flipH: box.flipH, flipV: box.flipV };

  if (name === 'pic') {
    const blip = walk(node, 'blipFill', 'blip');
    const rel = scope.rels.get(attr(blip, 'r:embed') ?? blip?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed'));
    const data = rel && scope.files[rel.target];
    if (!data) {
      scope.warn('image');
      return null;
    }
    const ext = rel.target.split('.').pop().toLowerCase();
    const crop = walk(node, 'blipFill', 'srcRect');
    return {
      kind: 'image',
      ...item,
      data,
      ext,
      crop: crop ? { l: (num(crop, 'l') ?? 0) / 100000, t: (num(crop, 't') ?? 0) / 100000, r: (num(crop, 'r') ?? 0) / 100000, b: (num(crop, 'b') ?? 0) / 100000 } : null,
    };
  }

  if (name === 'graphicFrame') {
    const graphicData = walk(node, 'graphic', 'graphicData');
    const table = kid(graphicData, 'tbl');
    if (table) return readTable(table, item, scope);
    const uri = attr(graphicData, 'uri') ?? '';
    scope.warn(/chart/i.test(uri) ? 'chart' : /diagram/i.test(uri) ? 'smartart' : 'object');
    return { kind: 'placeholder', ...item };
  }

  // Shape or connector.
  const prst = attr(kid(spPr, 'prstGeom'), 'prst') ?? (kid(spPr, 'custGeom') ? 'custom' : 'rect');
  let kind = PRESET_KINDS.has(prst) ? prst : 'rect';
  if (!PRESET_KINDS.has(prst) && !(name === 'sp' && !spPr)) scope.warn('shapes');
  if (name === 'cxnSp' && !['line', 'straightConnector1'].includes(prst)) kind = 'line';

  const fillRef = styleColor(node, 'fillRef', theme);
  const lnRef = styleColor(node, 'lnRef', theme);
  const fontRef = walk(node, 'style', 'fontRef');
  const phFill = fillRef?.color?.color;
  let fill = readFill(spPr, theme, phFill);
  if (fill === undefined) fill = fillRef?.idx > 0 ? fillRef.color : null;
  if (name === 'cxnSp') fill = null;

  const ln = kid(spPr, 'ln');
  let line = null;
  if (ln && kid(ln, 'noFill')) line = null;
  else if (ln && readFill(ln, theme, lnRef?.color?.color)) line = { width: (num(ln, 'w') ?? 12700) / EMU, color: readFill(ln, theme, lnRef?.color?.color) };
  else if (lnRef?.idx > 0 && !(ln && kid(ln, 'noFill'))) line = { width: (num(ln, 'w') ?? 9525 * lnRef.idx) / EMU, color: lnRef.color };
  if (name === 'cxnSp' && !line) line = { width: 1, color: { color: '#000000', alpha: 1 } };

  const txBody = kid(node, 'txBody');
  let text = null;
  if (txBody && name !== 'cxnSp') {
    const bodyNodes = [kid(txBody, 'bodyPr'), layoutShape && walk(layoutShape, 'txBody', 'bodyPr'), masterShape && walk(masterShape, 'txBody', 'bodyPr')].filter(Boolean);
    const family_ = ph ? family(ph.type) : null;
    const styles = scope.master?.txStyles;
    const base = family_ === 'title' ? kid(styles, 'titleStyle') : family_ === 'body' ? kid(styles, 'bodyStyle') : kid(styles, 'otherStyle');
    const styleNodes = [base, masterShape && walk(masterShape, 'txBody', 'lstStyle'), layoutShape && walk(layoutShape, 'txBody', 'lstStyle'), kid(txBody, 'lstStyle')].filter(Boolean);
    const defaultColor = fontRef ? readColor(fontRef, theme) : null;
    const paragraphs = readText(txBody, { theme, styleNodes, defaultColor, slideNumber: scope.slideNumber, warn: scope.warn });
    if (paragraphs) text = { paragraphs, body: readBodyPr(bodyNodes) };
    if (text?.body.vertical) scope.warn('verticalText');
  }
  if (!fill && !line && !text) return null;
  return { kind, ...item, fill, line, text };
}

function readTable(table, item, scope) {
  const { theme } = scope;
  const cols = kids(kid(table, 'tblGrid'), 'gridCol').map((col) => num(col, 'w') / EMU);
  const props = kid(table, 'tblPr');
  const firstRow = attr(props, 'firstRow') === '1';
  const bandRow = attr(props, 'bandRow') === '1';
  const accent = { color: theme.colors.accent1 ?? '#4472c4', alpha: 1 };
  const styleNodes = [kid(scope.master?.txStyles, 'otherStyle')].filter(Boolean);
  const rows = kids(table, 'tr').map((tr, rowIndex) => {
    const header = firstRow && rowIndex === 0;
    return {
      h: num(tr, 'h') / EMU,
      cells: kids(tr, 'tc').map((tc) => {
        const tcPr = kid(tc, 'tcPr');
        const explicit = readFill(tcPr, theme);
        const fill = explicit !== undefined ? explicit : header ? accent : bandRow && rowIndex % 2 === 1 ? { color: '#e9ebf5', alpha: 1 } : bandRow ? { color: '#cfd5ea', alpha: 1 } : null;
        const defaultColor = header && explicit === undefined ? { color: '#ffffff', alpha: 1 } : null;
        const paragraphs = kid(tc, 'txBody') ? readText(kid(tc, 'txBody'), { theme, styleNodes, defaultColor, slideNumber: scope.slideNumber, warn: scope.warn }) : null;
        if (paragraphs && header) for (const para of paragraphs) for (const run of para.runs) run.bold = true;
        return { fill, paragraphs, span: num(tc, 'gridSpan') ?? 1, merged: attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1' };
      }),
    };
  });
  return { kind: 'table', ...item, cols, rows };
}

// --- Slides -----------------------------------------------------------------------

function readBackground(root, theme) {
  const bgPr = walk(root, 'cSld', 'bg', 'bgPr');
  const fill = readFill(bgPr, theme);
  if (fill) return fill;
  const ref = walk(root, 'cSld', 'bg', 'bgRef');
  return ref ? readColor(ref, theme) : null;
}

/**
 * @param {Uint8Array} bytes
 * @returns {{ width: number, height: number, slides: object[], warnings: string[] }}  size in points
 */
export function parsePptx(bytes) {
  const files = unzipSync(bytes);
  const presentation = parseXml(files, 'ppt/presentation.xml');
  if (!presentation) throw new Error('Not a PowerPoint file');
  const size = kid(presentation, 'sldSz');
  const width = (num(size, 'cx') ?? 9144000) / EMU;
  const height = (num(size, 'cy') ?? 6858000) / EMU;
  const rels = readRels(files, 'ppt/presentation.xml');
  const warnings = new Set();
  const warn = (code) => warnings.add(code);
  const masters = new Map();

  const slides = [];
  const ids = kids(kid(presentation, 'sldIdLst'), 'sldId');
  ids.forEach((sldId, index) => {
    const path = rels.get(sldId.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? attr(sldId, 'r:id'))?.target;
    const root = path && parseXml(files, path);
    if (!root) return;
    const slideRels = readRels(files, path);
    const layoutPath = [...slideRels.values()].find((rel) => rel.type === 'slideLayout')?.target;
    const layoutRoot = layoutPath && parseXml(files, layoutPath);
    const layoutRels = layoutPath ? readRels(files, layoutPath) : new Map();
    const masterPath = [...layoutRels.values()].find((rel) => rel.type === 'slideMaster')?.target;
    const master = masterPath ? loadMaster(files, masterPath, masters) : null;
    const theme = master?.theme ?? { colors: {}, map: DEFAULT_MAP };
    const layout = layoutRoot ? { root: layoutRoot, tree: walk(layoutRoot, 'cSld', 'spTree') } : null;
    const base = { master, layout, theme, group: IDENTITY, slideNumber: index + 1, warn };

    const items = [];
    if (master && layoutRoot?.getAttribute('showMasterSp') !== '0') {
      readTree(master.tree, { ...base, files, rels: master.rels, decorOnly: true }, items);
    }
    if (layout) readTree(layout.tree, { ...base, files, rels: layoutRels, decorOnly: true }, items);
    readTree(walk(root, 'cSld', 'spTree'), { ...base, files, rels: slideRels }, items);

    slides.push({
      hidden: attr(root, 'show') === '0',
      background: readBackground(root, theme) ?? (layoutRoot && readBackground(layoutRoot, theme)) ?? (master && readBackground(master.root, theme)) ?? { color: '#ffffff', alpha: 1 },
      items,
    });
  });
  if (!slides.length) throw new Error('No slides');
  return { width, height, slides, warnings: [...warnings] };
}
