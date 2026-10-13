/**
 * Reading documents into plain text for detection, and writing them back
 * with the chosen spans replaced:
 *
 *   text  .txt, .md, .csv...  ->  same text, replaced
 *   docx  Word                ->  the same .docx, text replaced in place (formatting kept)
 *   pdf   PDF                 ->  pages with finds turned into images with boxes
 *                                 (true redaction: nothing survives under a box)
 *   image JPG, PNG, WebP      ->  PNG with boxes; text read with OCR
 *
 * Scanned PDF pages (no text layer) are read with OCR as well. Every reader
 * returns { kind, name, text, ... } where `text` is what detection and the
 * review see, and the rest maps offsets in it back to the source.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { fold } from './detect';

export const ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.xml,.html,.htm,.srt,.vtt,.log,.rtf,image/jpeg,image/png,image/webp,application/pdf,text/*';

/** UI language -> Tesseract language, plus English and Romanian for mixed papers. */
const OCR_FOR = { ro: 'ron', en: 'eng', de: 'deu', fr: 'fra', es: 'spa', it: 'ita', hu: 'hun', pt: 'por', nl: 'nld', pl: 'pol', cs: 'ces', bg: 'bul', uk: 'ukr', tr: 'tur' };
const ocrLanguages = (locale) => [...new Set([OCR_FOR[locale] ?? 'eng', 'eng', 'ron'])].join('+');

export function kindOf(file) {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (name.endsWith('.docx')) return 'docx';
  if (/^image\/(jpeg|png|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/.test(name)) return 'image';
  if (/\.(doc|odt|pages)$/.test(name)) return null;
  return 'text';
}

// --- Text ----------------------------------------------------------------------------

export function fromText(text, name = 'text.txt') {
  return { kind: 'text', name, text };
}

// --- Word -------------------------------------------------------------------------------

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const TEXT_PARTS = /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/;

/** Text nodes of a paragraph that belong to it, not to a text box nested inside. */
function paragraphNodes(paragraph) {
  const out = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (child.namespaceURI === W && child.localName === 'p') continue;
      if (child.namespaceURI === W && ['t', 'delText', 'instrText', 'tab', 'br', 'cr'].includes(child.localName)) out.push(child);
      else walk(child);
    }
  };
  walk(paragraph);
  return out;
}

/** A .docx as text plus the map back to its XML; also used by the MCP server. */
export function docxFromBytes(bytes, name = 'document.docx') {
  const files = unzipSync(bytes);
  const parts = [];
  const segments = []; // { part, node, start, end } for text nodes only
  let text = '';
  const order = (path) => (path === 'word/document.xml' ? 0 : 1);
  for (const path of Object.keys(files).filter((p) => TEXT_PARTS.test(p)).sort((a, b) => order(a) - order(b) || a.localeCompare(b))) {
    const doc = new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml');
    if (doc.documentElement.localName === 'parsererror') continue;
    parts.push({ path, doc });
    for (const paragraph of doc.getElementsByTagNameNS(W, 'p')) {
      for (const node of paragraphNodes(paragraph)) {
        if (node.localName === 'tab') text += '\t';
        else if (node.localName === 'br' || node.localName === 'cr') text += '\n';
        else {
          const value = node.textContent;
          segments.push({ node, start: text.length, end: text.length + value.length });
          text += value;
        }
      }
      text += '\n';
    }
    text += '\n';
  }
  if (!parts.length) throw new Error('Not a Word document');
  return { kind: 'docx', name, text, files, parts, segments };
}

const CORE_PEOPLE = ['creator', 'lastModifiedBy', 'title', 'subject', 'description', 'keywords'];

/** Author names, company and the like from the file's properties and change tracking. */
function scrubDocxMetadata(files) {
  const out = {};
  const core = files['docProps/core.xml'];
  if (core) {
    const doc = new DOMParser().parseFromString(strFromU8(core), 'application/xml');
    for (const node of [...doc.documentElement.children]) if (CORE_PEOPLE.includes(node.localName)) node.textContent = '';
    out['docProps/core.xml'] = strToU8(new XMLSerializer().serializeToString(doc));
  }
  const app = files['docProps/app.xml'];
  if (app) {
    const doc = new DOMParser().parseFromString(strFromU8(app), 'application/xml');
    for (const node of [...doc.documentElement.children]) if (['Company', 'Manager'].includes(node.localName)) node.textContent = '';
    out['docProps/app.xml'] = strToU8(new XMLSerializer().serializeToString(doc));
  }
  return out;
}

/** Comment and tracked-change authors become "-". */
function scrubAuthors(doc) {
  for (const node of doc.getElementsByTagName('*')) {
    for (const name of ['author', 'initials']) {
      if (node.hasAttributeNS(W, name)) node.setAttributeNS(W, `w:${name}`, name === 'author' ? '-' : '');
    }
  }
}

/** The .docx with `spans` replaced, as bytes. */
export function docxBytes(doc, spans, replace) {
  // Each node's new text: a span's replacement goes where it starts, the rest of it is cut.
  const edits = new Map(); // node -> [{ from, to, value }]
  let s = 0;
  for (const segment of doc.segments) {
    while (s < spans.length && spans[s].end <= segment.start) s++;
    for (let i = s; i < spans.length && spans[i].start < segment.end; i++) {
      const span = spans[i];
      const from = Math.max(span.start, segment.start) - segment.start;
      const to = Math.min(span.end, segment.end) - segment.start;
      const value = span.start >= segment.start ? replace(span) : '';
      if (!edits.has(segment.node)) edits.set(segment.node, []);
      edits.get(segment.node).push({ from, to, value });
    }
  }
  for (const [node, list] of edits) {
    let value = node.textContent;
    for (const { from, to, value: put } of list.sort((a, b) => b.from - a.from)) value = value.slice(0, from) + put + value.slice(to);
    node.textContent = value;
    if (node.localName === 't' || node.localName === 'delText') node.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  }

  const out = { ...doc.files, ...scrubDocxMetadata(doc.files) };
  for (const part of doc.parts) {
    scrubAuthors(part.doc);
    out[part.path] = strToU8(new XMLSerializer().serializeToString(part.doc));
  }
  // Links pointing at a hidden e-mail or address (mailto:ion@...) lose their target.
  const hidden = spans.map((span) => fold(span.text));
  for (const path of Object.keys(out).filter((p) => p.endsWith('.rels'))) {
    const xml = strFromU8(out[path]);
    const cleaned = xml.replace(/Target="([^"]*)"([^>]*TargetMode="External")/g, (all, target, rest) =>
      hidden.some((value) => fold(decodeURIComponent(target.replace(/&amp;/g, '&'))).includes(value)) ? `Target="#"${rest}` : all,
    );
    if (cleaned !== xml) out[path] = strToU8(cleaned);
  }
  if (out['word/people.xml']) {
    out['word/people.xml'] = strToU8(strFromU8(out['word/people.xml']).replace(/w15:author="[^"]*"/g, 'w15:author="-"').replace(/w15:userId="[^"]*"/g, 'w15:userId="-"'));
  }
  return zipSync(out);
}

// --- OCR (scanned pages and photos) -----------------------------------------------------

/** OCR words appended to `text`, each remembering its box in fractions of the canvas. */
function appendOcr(result, start) {
  let text = '';
  const words = [];
  for (const line of result.lines) {
    for (const [i, word] of line.words.entries()) {
      if (i) text += ' ';
      words.push({
        start: start + text.length,
        end: start + text.length + word.text.length,
        line: words.length && i ? words.at(-1).line : words.length,
        box: {
          x: word.bbox.x0 / result.width,
          y: word.bbox.y0 / result.height,
          w: (word.bbox.x1 - word.bbox.x0) / result.width,
          h: (word.bbox.y1 - word.bbox.y0) / result.height,
        },
      });
      text += word.text;
    }
    text += '\n';
  }
  return { text, words };
}

/** Boxes for the words a span touches, joined along each line. */
function wordBoxes(words, span) {
  const boxes = [];
  for (const word of words) {
    if (word.end <= span.start || word.start >= span.end) continue;
    const last = boxes.at(-1);
    if (last && last.line === word.line) {
      const right = Math.max(last.x + last.w, word.box.x + word.box.w);
      const bottom = Math.max(last.y + last.h, word.box.y + word.box.h);
      last.x = Math.min(last.x, word.box.x);
      last.y = Math.min(last.y, word.box.y);
      last.w = right - last.x;
      last.h = bottom - last.y;
    } else boxes.push({ ...word.box, line: word.line });
  }
  // A little margin, so no edge of a letter peeks out.
  return boxes.map(({ x, y, w, h }) => ({ x: x - h * 0.08, y: y - h * 0.12, w: w + h * 0.16, h: h * 1.24 }));
}

let ocrWorker = null;
async function ocr(canvas, locale, onProgress) {
  const { createOcr, recognize } = await import('../pdf/ocr');
  const languages = ocrLanguages(locale);
  if (ocrWorker?.languages !== languages) {
    await ocrWorker?.worker.terminate();
    ocrWorker = { languages, worker: await createOcr(languages, onProgress) };
  }
  return recognize(ocrWorker.worker, canvas, { romanian: languages.includes('ron') });
}

export async function releaseOcr() {
  await ocrWorker?.worker.terminate();
  ocrWorker = null;
}

// --- Images ------------------------------------------------------------------------------

async function readImage(file, { locale, onProgress }) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  onProgress?.({ stage: 'ocr', done: 0, total: 1 });
  const { text, words } = appendOcr(await ocr(canvas, locale, (p) => onProgress?.({ stage: 'ocr', done: p, total: 1 })), 0);
  return { kind: 'image', name: file.name, text, words, canvas, ocr: true };
}

function paintBoxes(ctx, width, height, boxes, color, textColor) {
  ctx.fillStyle = color;
  for (const box of boxes) ctx.fillRect(box.x * width, box.y * height, box.w * width, box.h * height);
  for (const box of boxes) {
    if (!box.label) continue;
    const w = box.w * width;
    const h = box.h * height;
    let size = h * 0.6;
    ctx.font = `600 ${size}px sans-serif`;
    const measured = ctx.measureText(box.label).width;
    if (measured > w * 0.94) size *= (w * 0.94) / measured;
    ctx.font = `600 ${Math.max(4, size)}px sans-serif`;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(box.label, box.x * width + w / 2, box.y * height + h / 2);
    ctx.fillStyle = color;
  }
}

async function writeImage(doc, spans, replace, { color, textColor, labels }) {
  const canvas = document.createElement('canvas');
  canvas.width = doc.canvas.width;
  canvas.height = doc.canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(doc.canvas, 0, 0);
  const boxes = spans.flatMap((span) => wordBoxes(doc.words, span).map((box, i) => ({ ...box, label: labels && i === 0 ? replace(span) : null })));
  paintBoxes(ctx, canvas.width, canvas.height, boxes, color, textColor);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

// --- PDF ---------------------------------------------------------------------------------

async function readPdf(file, { password, locale, onProgress }) {
  const { openPdf, closePdf, renderPage } = await import('../pdf/render');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await openPdf(bytes, password);
  let text = '';
  const pages = [];
  let scanned = 0;
  try {
    for (let index = 0; index < pdf.numPages; index++) {
      onProgress?.({ stage: 'read', done: index, total: pdf.numPages });
      const page = await pdf.getPage(index + 1);
      const viewport = page.getViewport({ scale: 1, rotation: page.rotate });
      const content = await page.getTextContent();
      const items = [];
      for (const item of content.items) {
        if (!('str' in item)) continue;
        if (item.str) {
          items.push({
            start: text.length,
            end: text.length + item.str.length,
            str: item.str,
            transform: item.transform,
            width: item.width,
            height: item.height,
            fontFamily: content.styles[item.fontName]?.fontFamily,
          });
          text += item.str;
        }
        if (item.hasEOL) text += '\n';
        else if (item.str && !/\s$/.test(item.str)) text += ' ';
      }
      const entry = { index, items, viewport: { transform: viewport.transform, width: viewport.width, height: viewport.height } };
      page.cleanup();
      // No text layer worth the name: a scan. Read it.
      if (items.reduce((sum, item) => sum + item.str.trim().length, 0) < 20) {
        scanned++;
        const { OCR_DPI } = await import('../pdf/ocr');
        const canvas = await renderPage(pdf, index, { dpi: OCR_DPI });
        onProgress?.({ stage: 'ocr', done: index, total: pdf.numPages });
        const result = await ocr(canvas, locale, (p) => onProgress?.({ stage: 'ocr', done: index + p, total: pdf.numPages }));
        const read = appendOcr(result, text.length);
        text += read.text;
        entry.words = read.words;
        entry.items = [];
      }
      pages.push(entry);
      text += '\n';
    }
  } finally {
    await closePdf(pdf);
  }
  return { kind: 'pdf', name: file.name, text, pages, bytes, password, ocr: scanned > 0 };
}

const toViewport = (viewport) => ({
  width: viewport.width,
  height: viewport.height,
  convertToViewportPoint: (x, y) => {
    const [a, b, c, d, e, f] = viewport.transform;
    return [a * x + c * y + e, b * x + d * y + f];
  },
});

async function writePdf(doc, spans, replace, { color, textColor, labels }) {
  const { itemBox } = await import('../pdf/search');
  const { redactPdf } = await import('../pdf/build');
  const { PDFDocument, PDFName } = await import('@cantoo/pdf-lib');
  const boxes = new Map();
  for (const page of doc.pages) {
    const list = [];
    const viewport = toViewport(page.viewport);
    for (const span of spans) {
      if (page.words) {
        list.push(...wordBoxes(page.words, span).map((box, i) => ({ ...box, label: labels && i === 0 ? replace(span) : null })));
        continue;
      }
      let first = true;
      for (const item of page.items) {
        if (item.end <= span.start || item.start >= span.end) continue;
        const box = itemBox(item, item.fontFamily, viewport, Math.max(span.start, item.start) - item.start, Math.min(span.end, item.end) - item.start);
        list.push({ ...box, label: labels && first ? replace(span) : null });
        first = false;
      }
    }
    if (list.length) boxes.set(page.index, list);
  }
  // pdf-lib needs the file decrypted; pdf.js read it with the password already.
  let source = doc.bytes;
  if (doc.password) {
    const decrypted = await PDFDocument.load(source, { password: doc.password, ignoreEncryption: false });
    source = await decrypted.save();
  }
  const redacted = await redactPdf(source, boxes, { dpi: 200, color, textColor });
  // Author, title and the XMP copy of them can name people too.
  const out = await PDFDocument.load(redacted, { updateMetadata: false });
  out.setTitle('');
  out.setAuthor('');
  out.setSubject('');
  out.setKeywords([]);
  out.setCreator('');
  out.setProducer('app.ionelul.com');
  out.catalog.delete(PDFName.of('Metadata'));
  return new Blob([await out.save({ useObjectStreams: true })], { type: 'application/pdf' });
}

// --- Entry points --------------------------------------------------------------------------

/**
 * @param {File} file
 * @param {{ password?: string, locale: string, onProgress?: (p: { stage: 'read' | 'ocr', done: number, total: number }) => void }} options
 */
export async function readDocument(file, options) {
  const kind = kindOf(file);
  if (kind === 'pdf') return readPdf(file, options);
  if (kind === 'docx') return docxFromBytes(new Uint8Array(await file.arrayBuffer()), file.name);
  if (kind === 'image') return readImage(file, options);
  if (kind === 'text') {
    const { readTextFile } = await import('../files');
    return fromText(await readTextFile(file), file.name);
  }
  throw new Error('Unsupported format');
}

/**
 * The anonymized file.
 *
 * @param {Array} spans  Sorted, not overlapping.
 * @param {(span) => string} replace
 * @param {{ color?: string, textColor?: string, labels?: boolean }} [options]
 *   For PDF and images: box colour, and whether boxes show the replacement.
 * @returns {Promise<{ blob: Blob, name: string }>}
 */
export async function writeDocument(doc, spans, replace, { color = '#000000', textColor = '#ffffff', labels = true } = {}) {
  const base = doc.name.replace(/\.[^.]+$/, '') || 'document';
  const extension = doc.name.match(/\.[^.]+$/)?.[0] ?? '.txt';
  if (doc.kind === 'docx') {
    return { blob: new Blob([docxBytes(doc, spans, replace)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), name: `${base}-anonymized.docx` };
  }
  if (doc.kind === 'pdf') return { blob: await writePdf(doc, spans, replace, { color, textColor, labels }), name: `${base}-anonymized.pdf` };
  if (doc.kind === 'image') return { blob: await writeImage(doc, spans, replace, { color, textColor, labels }), name: `${base}-anonymized.png` };
  const { applyToText } = await import('./detect');
  return { blob: new Blob([applyToText(doc.text, spans, replace)], { type: 'text/plain;charset=utf-8' }), name: `${base}-anonymized${extension}` };
}
