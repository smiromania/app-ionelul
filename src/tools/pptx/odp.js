/**
 * Reads an OpenDocument presentation (.odp) into the same drawing model as
 * parse.js, so pdf.js can draw it. ODF keeps shapes in content.xml and named
 * styles (with parents) in styles.xml; positions are absolute on each slide.
 * Charts, gradients, rotation and effects are skipped or approximated.
 */
import { strFromU8, unzipSync } from 'fflate';

const attr = (node, name) => node?.getAttribute(name) ?? null;
const kids = (node, name) => (node ? [...node.children].filter((child) => child.localName === name) : []);
const kid = (node, name) => kids(node, name)[0] ?? null;

const parseXml = (files, path) => {
  const bytes = files[path];
  return bytes ? new DOMParser().parseFromString(strFromU8(bytes), 'application/xml').documentElement : null;
};

/** A length such as "25.4cm", "10in" or "12pt" in points; null if absent. */
function pts(value) {
  if (!value) return null;
  const match = /^(-?[\d.]+)\s*(cm|mm|in|pt|px|pc)?$/.exec(value.trim());
  if (!match) return null;
  const n = Number(match[1]);
  return n * { cm: 28.3465, mm: 2.83465, in: 72, pt: 1, px: 0.75, pc: 12 }[match[2] ?? 'pt'];
}

const BLACK = { color: '#000000', alpha: 1 };
const solid = (hex) => (hex && /^#[0-9a-f]{6}$/i.test(hex) ? { color: hex.toLowerCase(), alpha: 1 } : null);

// --- Styles -----------------------------------------------------------------------

/** All named styles of content.xml and styles.xml, by "family:name". */
function collectStyles(roots) {
  const styles = new Map();
  const listStyles = new Map();
  const gradients = new Map();
  for (const root of roots) {
    for (const group of root ? [...root.children] : []) {
      if (!['styles', 'automatic-styles', 'master-styles'].includes(group.localName)) continue;
      for (const node of group.children) {
        if (node.localName === 'style') {
          const props = {};
          for (const child of node.children) {
            const target = (props[child.localName] ??= {});
            for (const { name, value } of child.attributes) target[name] = value;
          }
          styles.set(`${attr(node, 'style:family')}:${attr(node, 'style:name')}`, { parent: attr(node, 'style:parent-style-name'), family: attr(node, 'style:family'), props });
        } else if (node.localName === 'list-style') {
          listStyles.set(attr(node, 'style:name'), node);
        } else if (node.localName === 'gradient') {
          gradients.set(attr(node, 'draw:name'), node);
        }
      }
    }
  }
  return { styles, listStyles, gradients };
}

/** The properties of a style merged with its parents (the child wins), per kind of properties. */
function resolveStyle(registry, family, name) {
  const merged = {};
  const chain = [];
  for (let current = name, guard = 0; current && guard < 12; guard++) {
    const style = registry.styles.get(`${family}:${current}`);
    if (!style) break;
    chain.unshift(style);
    current = style.parent;
  }
  for (const style of chain) for (const [kind, values] of Object.entries(style.props)) merged[kind] = { ...merged[kind], ...values };
  return merged;
}

const mergeProps = (...parts) => {
  const out = {};
  for (const part of parts) for (const [kind, values] of Object.entries(part ?? {})) out[kind] = { ...out[kind], ...values };
  return out;
};

// --- Text -------------------------------------------------------------------------

function fontSize(value, current) {
  if (!value) return current;
  if (value.endsWith('%')) return (current * parseFloat(value)) / 100;
  return pts(value) ?? current;
}

function applyText(run, tp) {
  if (!tp) return run;
  run.size = fontSize(tp['fo:font-size'], run.size);
  if (tp['fo:font-weight']) run.bold = tp['fo:font-weight'] === 'bold' || Number(tp['fo:font-weight']) >= 600;
  if (tp['fo:font-style']) run.italic = tp['fo:font-style'] === 'italic' || tp['fo:font-style'] === 'oblique';
  const color = solid(tp['fo:color']);
  if (color) run.color = color;
  return run;
}

const ALIGN = { start: 'l', left: 'l', center: 'ctr', end: 'r', right: 'r', justify: 'l' };

/**
 * Paragraphs of a text container (text-box, shape, table cell) with styles applied.
 * @param {object} base  Default run properties for the container.
 */
function readParagraphs(container, ctx, base, levelStyle, defaultAlign = 'l') {
  const { registry } = ctx;
  const paragraphs = [];
  const counters = [];

  const walkParagraph = (p, depth, list) => {
    const style = resolveStyle(registry, 'paragraph', attr(p, 'text:style-name'));
    const level = Math.max(0, depth - 1);
    const defaults = levelStyle ? levelStyle(level + 1) : null;
    const run = applyText(applyText({ ...base }, defaults?.text), style['text-properties']);
    const pPr = { ...(defaults?.paragraph ?? {}), ...(style['paragraph-properties'] ?? {}) };

    const runs = [];
    const collect = (node, current) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          if (child.nodeValue) runs.push({ text: child.nodeValue.replace(/[\r\n\t]+/g, ' '), ...current });
          continue;
        }
        if (child.nodeType !== 1) continue;
        const name = child.localName;
        if (name === 'span' || name === 'a') {
          collect(child, applyText({ ...current }, resolveStyle(registry, 'text', attr(child, 'text:style-name'))['text-properties']));
        } else if (name === 's') {
          runs.push({ text: ' '.repeat(Number(attr(child, 'text:c') ?? 1)), ...current });
        } else if (name === 'tab') {
          runs.push({ text: '    ', ...current });
        } else if (name === 'line-break') {
          runs.push({ text: '\n', ...current });
        } else if (name === 'page-number') {
          runs.push({ text: String(ctx.slideNumber), ...current });
        } else if (name === 'initial-creator' || name === 'title' || name === 'date' || name === 'time') {
          if (child.textContent) runs.push({ text: child.textContent, ...current });
        }
      }
    };
    collect(p, run);

    let bullet = null;
    let marL = pts(pPr['fo:margin-left']) ?? 0;
    let indent = pts(pPr['fo:text-indent']) ?? 0;
    if (list) {
      const levelNode = [...list.children].find((n) => attr(n, 'text:level') === String(depth));
      const label = pts(kid(levelNode, 'list-level-properties')?.getAttribute('text:min-label-width')) ?? 18;
      const before = pts(kid(levelNode, 'list-level-properties')?.getAttribute('text:space-before')) ?? (depth - 1) * 18;
      marL = before + label;
      indent = -label;
      if (levelNode?.localName === 'list-level-style-number') {
        counters[depth] = (counters[depth] ?? 0) + 1;
        counters.length = depth + 1;
        bullet = { char: `${counters[depth]}.` };
      } else if (levelNode?.localName === 'list-level-style-image') {
        bullet = { char: '•' };
      } else {
        bullet = { char: attr(levelNode, 'text:bullet-char') || '•' };
        counters.length = 0;
      }
    } else {
      counters.length = 0;
    }

    const hasText = runs.some((r) => r.text.trim());
    paragraphs.push({
      runs,
      level,
      algn: ALIGN[pPr['fo:text-align']] ?? defaultAlign,
      marL,
      indent,
      bullet: hasText ? bullet : null,
      bulletColor: runs[0]?.color ?? run.color,
      size: runs.find((r) => r.text.trim())?.size ?? run.size,
      spcBef: pts(pPr['fo:margin-top']) ? { pts: pts(pPr['fo:margin-top']) } : null,
      lnSpc: pPr['fo:line-height']?.endsWith('%') ? { pct: parseFloat(pPr['fo:line-height']) / 100 } : null,
    });
  };

  const walkContainer = (node, depth, list) => {
    for (const child of node.children) {
      if (child.localName === 'p' || child.localName === 'h') walkParagraph(child, depth || 0, list);
      else if (child.localName === 'list') {
        const listStyle = ctx.registry.listStyles.get(attr(child, 'text:style-name')) ?? list;
        walkContainer(child, depth + 1, listStyle);
      } else if (child.localName === 'list-item' || child.localName === 'list-header') walkContainer(child, depth, list);
    }
  };
  walkContainer(container, 0, null);
  return paragraphs.some((p) => p.runs.some((r) => r.text.trim())) ? paragraphs : null;
}

// --- Shapes -----------------------------------------------------------------------

const GEOMETRY = {
  ellipse: 'ellipse',
  circle: 'ellipse',
  'round-rectangle': 'roundRect',
  'isosceles-triangle': 'triangle',
  triangle: 'triangle',
  diamond: 'diamond',
  rectangle: 'rect',
  'flowchart-process': 'rect',
  'flowchart-terminator': 'flowChartTerminator',
};

function frameBox(node) {
  const x = pts(attr(node, 'svg:x'));
  const y = pts(attr(node, 'svg:y'));
  const w = pts(attr(node, 'svg:width'));
  const h = pts(attr(node, 'svg:height'));
  return x === null || y === null || w === null || h === null ? null : { x, y, w, h };
}

function fillOf(gp, registry) {
  const mode = gp?.['draw:fill'];
  if (mode === 'solid') return solid(gp['draw:fill-color']);
  if (mode === 'gradient') return solid(registry.gradients.get(gp['draw:fill-gradient-name'])?.getAttribute('draw:start-color'));
  return null;
}

function lineOf(gp) {
  if (!gp || !gp['draw:stroke'] || gp['draw:stroke'] === 'none') return null;
  return { width: Math.max(0.25, pts(gp['svg:stroke-width']) ?? 0.5), color: solid(gp['svg:stroke-color']) ?? BLACK };
}

function bodyOf(gp, defaultAnchor) {
  const pad = pts(gp?.['fo:padding']);
  const side = (name) => pts(gp?.[`fo:padding-${name}`]) ?? pad ?? 7.2;
  const align = gp?.['draw:textarea-vertical-align'];
  return {
    anchor: align === 'middle' ? 'ctr' : align === 'bottom' ? 'b' : align === 'top' ? 't' : defaultAnchor,
    l: side('left'),
    t: side('top'),
    r: side('right'),
    b: side('bottom'),
    wrap: gp?.['fo:wrap-option'] !== 'no-wrap',
    fontScale: 1,
    vertical: false,
  };
}

/** Reads the shapes under `parent` into `out`. */
function readShapes(parent, ctx, out, { decorOnly = false } = {}) {
  for (const node of parent.children) {
    const name = node.localName;
    const cls = attr(node, 'presentation:class');
    if (decorOnly && cls) continue;

    if (name === 'g') {
      readShapes(node, ctx, out, { decorOnly });
      continue;
    }
    if (!['frame', 'custom-shape', 'rect', 'ellipse', 'circle', 'line', 'connector', 'polygon', 'polyline', 'path', 'regular-polygon'].includes(name)) continue;

    const registry = ctx.registry;
    const graphic = resolveStyle(registry, 'graphic', attr(node, 'draw:style-name'));
    const presentation = resolveStyle(registry, 'presentation', attr(node, 'presentation:style-name'));
    const merged = mergeProps(graphic, presentation);
    const gp = merged['graphic-properties'];
    let box = frameBox(node);
    if (!box && cls) box = ctx.masterFrames.get(cls) ?? null;

    if (name === 'line' || name === 'connector') {
      const x1 = pts(attr(node, 'svg:x1'));
      const y1 = pts(attr(node, 'svg:y1'));
      const x2 = pts(attr(node, 'svg:x2'));
      const y2 = pts(attr(node, 'svg:y2'));
      if ([x1, y1, x2, y2].some((v) => v === null)) continue;
      out.push({ kind: 'line', x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), rot: 0, flipH: x2 < x1, flipV: y2 < y1, fill: null, line: lineOf(gp) ?? { width: 1, color: BLACK }, text: null });
      continue;
    }
    if (!box) continue;
    const item = { ...box, rot: 0, flipH: false, flipV: false };

    if (name === 'frame') {
      const image = kid(node, 'image');
      const table = kid(node, 'table');
      const textBox = kid(node, 'text-box');
      if (image) {
        const href = attr(image, 'xlink:href');
        const data = href && ctx.files[href.replace(/^\.\//, '')];
        if (data) out.push({ kind: 'image', ...item, data, ext: href.split('.').pop().toLowerCase(), crop: null });
        else {
          ctx.warn('image');
          out.push({ kind: 'placeholder', ...item });
        }
      } else if (table) {
        out.push(readTable(table, item, ctx));
      } else if (textBox) {
        const base = applyText({ size: 18, bold: false, italic: false, color: BLACK }, merged['text-properties']);
        const levelStyle = cls === 'outline' || cls === 'title' || cls === 'subtitle' ? (n) => levelDefaults(registry, cls, n) : null;
        const paragraphs = readParagraphs(textBox, ctx, base, levelStyle);
        const fill = fillOf(gp, registry);
        const line = lineOf(gp);
        if (paragraphs || fill || line) out.push({ kind: 'rect', ...item, fill, line, text: paragraphs ? { paragraphs, body: bodyOf(gp, 't') } : null });
      } else if (kid(node, 'object') || kid(node, 'object-ole') || kid(node, 'plugin')) {
        ctx.warn('chart');
        out.push({ kind: 'placeholder', ...item });
      }
      continue;
    }

    // Shapes: rect, ellipse and custom shapes (their kind is in the enhanced geometry).
    const geometryType = attr(kid(node, 'enhanced-geometry'), 'draw:type') ?? '';
    let kind = name === 'ellipse' || name === 'circle' ? 'ellipse' : name === 'rect' ? 'rect' : GEOMETRY[geometryType.replace(/^(mso-spt\d+|ooxml-)/, '')] ?? 'rect';
    if (name === 'custom-shape' && !GEOMETRY[geometryType.replace(/^(mso-spt\d+|ooxml-)/, '')] && geometryType) ctx.warn('shapes');
    if (['polygon', 'polyline', 'path', 'regular-polygon'].includes(name)) {
      ctx.warn('shapes');
      kind = 'rect';
    }
    const base = applyText({ size: 18, bold: false, italic: false, color: BLACK }, merged['text-properties']);
    // Text inside a shape is centred unless its style says otherwise.
    const paragraphs = readParagraphs(node, ctx, base, null, 'ctr');
    const fill = fillOf(gp, registry);
    const line = lineOf(gp);
    if (fill || line || paragraphs) out.push({ kind, ...item, fill, line, text: paragraphs ? { paragraphs, body: bodyOf(gp, 'ctr') } : null });
  }
}

/** Default text properties for outline levels and titles, from the presentation styles in styles.xml. */
function levelDefaults(registry, cls, level) {
  const name = cls === 'outline' ? `Default-outline${level}` : cls === 'title' ? 'Default-title' : 'Default-subtitle';
  const style = resolveStyle(registry, 'presentation', name);
  return { text: style['text-properties'], paragraph: style['paragraph-properties'] };
}

function readTable(table, item, ctx) {
  const { registry } = ctx;
  const cols = [];
  for (const col of kids(table, 'table-column')) {
    const width = pts(resolveStyle(registry, 'table-column', attr(col, 'table:style-name'))['table-column-properties']?.['style:column-width']) ?? 60;
    for (let i = 0; i < Number(attr(col, 'table:number-columns-repeated') ?? 1); i++) cols.push(width);
  }
  const rows = kids(table, 'table-row').map((tr) => {
    const h = pts(resolveStyle(registry, 'table-row', attr(tr, 'table:style-name'))['table-row-properties']?.['style:row-height']) ?? 24;
    return {
      h,
      cells: [...tr.children]
        .filter((c) => c.localName === 'table-cell' || c.localName === 'covered-table-cell')
        .map((tc) => {
          const style = resolveStyle(registry, 'table-cell', attr(tc, 'table:style-name'));
          const fill = solid(style['table-cell-properties']?.['fo:background-color']);
          const base = applyText({ size: 18, bold: false, italic: false, color: BLACK }, style['text-properties']);
          return { fill, paragraphs: readParagraphs(tc, ctx, base, null), span: Number(attr(tc, 'table:number-columns-spanned') ?? 1), merged: tc.localName === 'covered-table-cell' };
        }),
    };
  });
  return { kind: 'table', ...item, cols, rows };
}

// --- Document ---------------------------------------------------------------------

/**
 * @param {Uint8Array} bytes
 * @returns {{ width: number, height: number, slides: object[], warnings: string[] }}  size in points
 */
export function parseOdp(bytes) {
  const files = unzipSync(bytes);
  const content = parseXml(files, 'content.xml');
  const stylesXml = parseXml(files, 'styles.xml');
  if (!content || !kid(kid(content, 'body'), 'presentation')) throw new Error('Not an OpenDocument presentation');
  const registry = collectStyles([content, stylesXml]);
  const warnings = new Set();
  const warn = (code) => warnings.add(code);

  // Master pages: slide size, background and the decorations every slide of that master carries.
  const masters = new Map();
  const masterStyles = kid(stylesXml, 'master-styles');
  const layouts = new Map();
  for (const group of [content, stylesXml]) {
    for (const node of kid(group, 'automatic-styles')?.children ?? []) {
      if (node.localName === 'page-layout') layouts.set(attr(node, 'style:name'), kid(node, 'page-layout-properties'));
    }
  }
  let width = 792;
  let height = 446.4;
  for (const master of kids(masterStyles, 'master-page')) {
    const layout = layouts.get(attr(master, 'style:page-layout-name'));
    const w = pts(attr(layout, 'fo:page-width'));
    const h = pts(attr(layout, 'fo:page-height'));
    const frames = new Map();
    for (const child of master.children) {
      const cls = attr(child, 'presentation:class');
      const box = cls && frameBox(child);
      if (box) frames.set(cls, box);
    }
    masters.set(attr(master, 'style:name'), { node: master, w, h, frames });
    if (w && h && masters.size === 1) {
      width = w;
      height = h;
    }
  }

  const slides = [];
  const pages = kids(kid(kid(content, 'body'), 'presentation'), 'page');
  pages.forEach((page, index) => {
    const master = masters.get(attr(page, 'draw:master-page-name'));
    const pageStyle = resolveStyle(registry, 'drawing-page', attr(page, 'draw:style-name'));
    const masterStyle = resolveStyle(registry, 'drawing-page', attr(master?.node, 'draw:style-name'));
    const dp = pageStyle['drawing-page-properties'] ?? {};
    const mp = masterStyle['drawing-page-properties'] ?? {};
    const background = fillOf(dp['draw:fill'] ? dp : mp, registry) ?? { color: '#ffffff', alpha: 1 };

    const ctx = { registry, files, warn, slideNumber: index + 1, masterFrames: master?.frames ?? new Map() };
    const items = [];
    if (master) readShapes(master.node, ctx, items, { decorOnly: true });
    readShapes(page, ctx, items);
    slides.push({ hidden: dp['presentation:visibility'] === 'hidden', background, items });
  });
  if (!slides.length) throw new Error('No slides');
  return { width, height, slides, warnings: [...warnings] };
}
