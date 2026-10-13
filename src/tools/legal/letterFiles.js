/**
 * A rendered letter (see letters.js) as an A4 PDF or a .docx. IBM Plex Sans
 * covers Latin, Romanian and Cyrillic, so every template language prints.
 */
import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import boldUrl from '../../assets/fonts/IBMPlexSans-Bold.ttf?url';
import regularUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';
import { buildDocx } from '../pdf/docx';

const PAGE = [595.28, 841.89];
const M = 64;
const SIZE = 10.5;
const LEADING = SIZE * 1.45;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.44, 0.46);

let fonts = null;
const loadFonts = () => (fonts ??= Promise.all([regularUrl, boldUrl].map((url) => fetch(url).then((r) => r.arrayBuffer()))));

function wrap(text, font, size, width) {
  const out = [];
  for (const paragraph of String(text ?? '').split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      line = word;
      while (font.widthOfTextAtSize(line, size) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut--;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    out.push(line);
  }
  return out;
}

/** @returns {Promise<Uint8Array>} */
export async function letterPdf(letter, { author = '' } = {}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await doc.embedFont(regularBytes, { subset: false });
  const bold = await doc.embedFont(boldBytes, { subset: false });
  doc.setTitle(letter.subject);
  doc.setAuthor(author);
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');

  const width = PAGE[0] - 2 * M;
  let page;
  let y;
  const newPage = () => {
    page = doc.addPage(PAGE);
    y = PAGE[1] - M;
  };
  newPage();
  const room = (needed) => {
    if (y - needed < M) newPage();
  };
  const line = (text, { x = M, font = regular, size = SIZE, color = INK, align = 'left', w = width } = {}) => {
    room(size * 1.45);
    const textWidth = font.widthOfTextAtSize(text, size);
    const dx = align === 'right' ? w - textWidth : align === 'center' ? (w - textWidth) / 2 : 0;
    page.drawText(text, { x: x + dx, y: y - size, size, font, color });
    y -= size * 1.45;
  };
  const gap = (n = LEADING * 0.7) => {
    y -= n;
  };

  for (const block of letter.blocks) {
    switch (block.type) {
      case 'from':
        block.lines.forEach((text, i) => line(text, { font: i === 0 ? bold : regular }));
        gap(LEADING * 1.4);
        break;
      case 'to': {
        const x = M + width * 0.5;
        block.lines.forEach((text, i) => wrap(text, i === 0 ? bold : regular, SIZE, width * 0.5).forEach((part) => line(part, { x, font: i === 0 ? bold : regular, w: width * 0.5 })));
        gap(LEADING * 1.4);
        break;
      }
      case 'placeDate':
        line(block.text, { align: 'right' });
        gap(LEADING);
        break;
      case 'title':
        gap(LEADING);
        line(block.text.toUpperCase(), { font: bold, size: 15, align: 'center' });
        gap(LEADING * 1.5);
        break;
      case 'subject':
        wrap(`${block.label} ${block.text}`, bold, SIZE, width).forEach((part) => line(part, { font: bold }));
        gap(LEADING);
        break;
      case 'list':
        for (const item of block.items) {
          const parts = wrap(item, regular, SIZE, width - 16);
          room(parts.length * LEADING);
          parts.forEach((part, i) => {
            if (i === 0) page.drawText('•', { x: M + 4, y: y - SIZE, size: SIZE, font: regular, color: INK });
            line(part, { x: M + 16, w: width - 16 });
          });
          gap(LEADING * 0.25);
        }
        gap(LEADING * 0.45);
        break;
      case 'signature':
        gap(LEADING * 1.2);
        room(LEADING * 4);
        line(block.label, { size: 8.5, color: MUTED });
        gap(LEADING * 1.6);
        page.drawLine({ start: { x: M, y }, end: { x: M + 180, y }, thickness: 0.6, color: MUTED });
        gap(4);
        if (block.name) line(block.name);
        break;
      default:
        wrap(block.text, regular, SIZE, width).forEach((part) => line(part));
        gap();
    }
  }
  return doc.save({ useObjectStreams: true });
}

/** @returns {Uint8Array} .docx bytes */
export function letterDocx(letter) {
  const blocks = [];
  const para = (text, options = {}) => blocks.push({ type: 'paragraph', align: options.align, style: options.style, runs: [{ text, bold: options.bold, size: options.size }] });
  for (const block of letter.blocks) {
    switch (block.type) {
      case 'from':
        block.lines.forEach((text, i) => para(text, { bold: i === 0 }));
        break;
      case 'to':
        block.lines.forEach((text, i) => para(text, { bold: i === 0, align: 'right' }));
        para('');
        break;
      case 'placeDate':
        para(block.text, { align: 'right' });
        break;
      case 'title':
        para(block.text.toUpperCase(), { bold: true, size: 15, align: 'center' });
        break;
      case 'subject':
        blocks.push({ type: 'paragraph', runs: [{ text: `${block.label} `, bold: true }, { text: block.text, bold: true }] });
        break;
      case 'list':
        block.items.forEach((item) => para(`•  ${item}`));
        break;
      case 'signature':
        para('');
        para(block.label, { size: 9 });
        para('');
        para('______________________');
        if (block.name) para(block.name);
        break;
      default:
        para(block.text);
    }
  }
  return buildDocx(blocks, { width: PAGE[0], height: PAGE[1], margin: M }, { title: letter.subject });
}
