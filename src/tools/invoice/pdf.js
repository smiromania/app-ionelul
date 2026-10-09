/**
 * A4 invoice PDF from the form's data: logo, seller and buyer, dates, line
 * items (wrapping and flowing over pages), VAT breakdown, totals, payment
 * details and notes. IBM Plex Sans covers Romanian diacritics.
 */
import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { computeTotals } from './totals';
import boldUrl from '../../assets/fonts/IBMPlexSans-Bold.ttf?url';
import regularUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';

const PAGE = [595.28, 841.89];
const M = 40;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.44, 0.46);
const LINE = rgb(0.82, 0.84, 0.85);
const FILL = rgb(0.95, 0.96, 0.96);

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

/**
 * @param {object} data   The form state (parties, dates, items, notes, logo bytes).
 * @param {object} L      Labels (messages.invoiceMaker.pdf).
 * @param {(n: number) => string} fmt   Money formatter (no currency).
 * @param {(iso: string) => string} date
 * @returns {Promise<Uint8Array>}
 */
export async function invoicePdf(data, L, fmt, date) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await doc.embedFont(regularBytes, { subset: false });
  const bold = await doc.embedFont(boldBytes, { subset: false });
  doc.setTitle(`${data.title} ${data.number}`.trim());
  doc.setAuthor(data.seller.name ?? '');
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');

  const totals = computeTotals(data.items);
  let page;
  let y;
  const pages = [];
  const newPage = () => {
    page = doc.addPage(PAGE);
    pages.push(page);
    y = PAGE[1] - M;
  };
  const textAt = (value, x, yy, { size = 9, font = regular, color = INK, align = 'left', width } = {}) => {
    const s = String(value ?? '');
    const w = font.widthOfTextAtSize(s, size);
    const dx = align === 'right' ? (width ?? 0) - w : align === 'center' ? ((width ?? 0) - w) / 2 : 0;
    page.drawText(s, { x: x + dx, y: yy, size, font, color });
  };
  const rule = (yy, color = LINE) => page.drawLine({ start: { x: M, y: yy }, end: { x: PAGE[0] - M, y: yy }, thickness: 0.6, color });

  newPage();

  // Header: logo or seller name on the left, title and number on the right.
  let headerBottom = y;
  if (data.logo) {
    const image = data.logo.type === 'image/png' ? await doc.embedPng(data.logo.bytes) : await doc.embedJpg(data.logo.bytes);
    const k = Math.min(150 / image.width, 56 / image.height);
    page.drawImage(image, { x: M, y: y - image.height * k, width: image.width * k, height: image.height * k });
    headerBottom = y - image.height * k;
  } else {
    textAt(data.seller.name, M, y - 14, { size: 14, font: bold });
    headerBottom = y - 20;
  }
  const titleW = PAGE[0] - 2 * M;
  textAt(data.title.toUpperCase(), M, y - 14, { size: 18, font: bold, align: 'right', width: titleW });
  textAt(`${L.number} ${data.number}`, M, y - 32, { size: 10, align: 'right', width: titleW, color: MUTED });
  y = Math.min(headerBottom, y - 40) - 22;

  // Dates.
  const dates = [
    [L.issueDate, data.issueDate ? date(data.issueDate) : ''],
    [L.dueDate, data.dueDate ? date(data.dueDate) : ''],
  ].filter(([, value]) => value);
  dates.forEach(([label, value], i) => {
    textAt(`${label}: `, M + i * 190, y, { size: 9, color: MUTED });
    textAt(value, M + i * 190 + regular.widthOfTextAtSize(`${label}: `, 9), y, { size: 9, font: bold });
  });
  if (dates.length) y -= 24;

  // Parties side by side.
  const colW = (PAGE[0] - 2 * M - 24) / 2;
  const partyLines = (p) =>
    [
      p.name && { text: p.name, font: bold },
      p.taxId && { text: `${L.taxId}: ${p.taxId}` },
      p.regNo && { text: `${L.regNo}: ${p.regNo}` },
      ...wrap(p.address, regular, 9, colW).filter(Boolean).map((text) => ({ text })),
      p.email && { text: p.email },
      p.phone && { text: p.phone },
    ].filter(Boolean);
  const parties = [
    [L.seller, partyLines(data.seller)],
    [L.buyer, partyLines(data.buyer)],
  ];
  const partyTop = y;
  let partyBottom = y;
  parties.forEach(([label, rows], i) => {
    const x = M + i * (colW + 24);
    textAt(label.toUpperCase(), x, partyTop, { size: 7.5, font: bold, color: MUTED });
    let py = partyTop - 14;
    for (const row of rows) {
      textAt(row.text, x, py, { size: 9.5, font: row.font ?? regular });
      py -= 13;
    }
    partyBottom = Math.min(partyBottom, py);
  });
  y = partyBottom - 14;

  // Items table.
  const cols = {
    no: { x: M, w: 22 },
    desc: { x: M + 22, w: 232 },
    qty: { x: M + 254, w: 50 },
    price: { x: M + 304, w: 76 },
    vat: { x: M + 380, w: 40 },
    total: { x: M + 420, w: PAGE[0] - 2 * M - 420 },
  };
  const header = () => {
    page.drawRectangle({ x: M, y: y - 18, width: PAGE[0] - 2 * M, height: 20, color: FILL });
    textAt('#', cols.no.x + 4, y - 11, { size: 8, font: bold, color: MUTED });
    textAt(L.description, cols.desc.x, y - 11, { size: 8, font: bold, color: MUTED });
    for (const key of ['qty', 'price', 'vat', 'total']) {
      textAt(L[key], cols[key].x, y - 11, { size: 8, font: bold, color: MUTED, align: 'right', width: cols[key].w - 6 });
    }
    y -= 28;
  };
  header();
  data.items.forEach((item, i) => {
    const descLines = wrap(item.description || ' ', regular, 9, cols.desc.w - 8);
    const rowH = Math.max(18, descLines.length * 12 + 6);
    if (y - rowH < M + 120) {
      newPage();
      header();
    }
    textAt(String(i + 1), cols.no.x + 4, y - 2, { size: 9, color: MUTED });
    descLines.forEach((line, k) => textAt(line, cols.desc.x, y - 2 - k * 12, { size: 9 }));
    textAt(String(item.qty), cols.qty.x, y - 2, { size: 9, align: 'right', width: cols.qty.w - 6 });
    textAt(fmt(Number(item.price) || 0), cols.price.x, y - 2, { size: 9, align: 'right', width: cols.price.w - 6 });
    textAt(`${Number(item.vat) || 0}%`, cols.vat.x, y - 2, { size: 9, align: 'right', width: cols.vat.w - 6 });
    textAt(fmt(totals.lines[i].net), cols.total.x, y - 2, { size: 9, align: 'right', width: cols.total.w - 6 });
    y -= rowH;
    rule(y + 4);
  });

  // Totals, right-aligned.
  if (y < M + 130) newPage();
  y -= 14;
  const boxX = PAGE[0] - M - 210;
  const line = (label, value, strong = false) => {
    textAt(label, boxX, y, { size: strong ? 11 : 9, font: strong ? bold : regular, color: strong ? INK : MUTED });
    textAt(value, boxX, y, { size: strong ? 11 : 9, font: strong ? bold : regular, align: 'right', width: 210 });
    y -= strong ? 18 : 14;
  };
  line(L.subtotal, `${fmt(totals.net)} ${data.currency}`);
  for (const row of totals.breakdown) line(`${L.vatLine} ${row.rate}% ${L.on} ${fmt(row.base)}`, `${fmt(row.vat)} ${data.currency}`);
  y -= 2;
  rule(y + 10, INK);
  y -= 2;
  line(L.grandTotal, `${fmt(totals.total)} ${data.currency}`, true);

  // Payment details and notes.
  y -= 10;
  const blocks = [
    [L.payment, [data.seller.bank && `${L.bank}: ${data.seller.bank}`, data.seller.iban && `IBAN: ${data.seller.iban}`].filter(Boolean).join('\n')],
    [L.notes, data.notes],
  ].filter(([, text]) => text && text.trim());
  for (const [label, text] of blocks) {
    const rows = wrap(text, regular, 9, PAGE[0] - 2 * M);
    if (y - rows.length * 12 - 20 < M) newPage();
    textAt(label.toUpperCase(), M, y, { size: 7.5, font: bold, color: MUTED });
    y -= 13;
    for (const row of rows) {
      textAt(row, M, y, { size: 9 });
      y -= 12;
    }
    y -= 10;
  }

  pages.forEach((p, i) => {
    page = p;
    textAt(`${i + 1} / ${pages.length}`, M, 22, { size: 8, color: MUTED, align: 'right', width: PAGE[0] - 2 * M });
  });

  return doc.save();
}
