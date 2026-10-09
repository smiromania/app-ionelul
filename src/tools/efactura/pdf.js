/**
 * Readable A4 PDF of an e-Factura: header, parties, line items (wrapping and
 * flowing over pages with a repeated header), totals, VAT breakdown, payment
 * details and notes. IBM Plex Sans covers Romanian diacritics.
 */
import { PDFDocument, rgb } from '@cantoo/pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import boldUrl from '../../assets/fonts/IBMPlexSans-Bold.ttf?url';
import regularUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';
import { UNIT_CODES } from './parse';

const PAGE = [595.28, 841.89];
const M = 36; // margin
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.44, 0.46);
const LINE = rgb(0.82, 0.84, 0.85);
const FILL = rgb(0.95, 0.96, 0.96);
const ACCENT = rgb(0.27, 0.48, 0.02);

let fonts = null;
const loadFonts = () =>
  (fonts ??= Promise.all([regularUrl, boldUrl].map((url) => fetch(url).then((r) => r.arrayBuffer()))));

/** Splits text into lines that fit `width` at `size`. */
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
      // A single word wider than the column is broken by characters.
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
 * @param {object} invoice   From parseEFactura.
 * @param {object} L         Labels (messages.efactura.inv).
 * @param {(n: number, digits?: number) => string} fmt  Number formatter.
 * @param {(iso: string) => string} date                Date formatter.
 * @returns {Promise<Uint8Array>}
 */
export async function invoicePdf(invoice, L, fmt, date) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await doc.embedFont(regularBytes, { subset: false });
  const bold = await doc.embedFont(boldBytes, { subset: false });
  doc.setTitle(`${L.types[invoice.typeCode] ?? L.invoice} ${invoice.number}`);
  doc.setAuthor(invoice.supplier?.name ?? '');
  doc.setProducer('app.ionelul.com');
  doc.setCreator('app.ionelul.com');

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
  const ensure = (height, onBreak) => {
    if (y - height < M + 24) {
      newPage();
      onBreak?.();
    }
  };

  newPage();
  const contentWidth = PAGE[0] - 2 * M;

  // --- Header -------------------------------------------------------------
  const title = (L.types[invoice.typeCode] ?? (invoice.credit ? L.creditNote : L.invoice)).toUpperCase();
  textAt(title, M, y - 20, { size: 20, font: bold, color: ACCENT });
  textAt(`${L.number} ${invoice.number}`, M, y - 38, { size: 11, font: bold });
  const meta = [
    [L.issueDate, date(invoice.issueDate)],
    invoice.dueDate && [L.dueDate, date(invoice.dueDate)],
    invoice.taxPointDate && [L.taxPointDate, date(invoice.taxPointDate)],
    [L.currency, invoice.currency],
    invoice.orderReference && [L.order, invoice.orderReference],
    invoice.contractReference && [L.contract, invoice.contractReference],
    invoice.billingReference && [L.corrects, invoice.billingReference],
  ].filter(Boolean);
  meta.forEach(([label, value], i) => {
    textAt(label, PAGE[0] - M - 210, y - 12 - i * 12, { size: 8, color: MUTED });
    textAt(value, PAGE[0] - M - 110, y - 12 - i * 12, { size: 9, font: bold, width: 110, align: 'right' });
  });
  y -= Math.max(52, 16 + meta.length * 12) + 10;

  // --- Parties ------------------------------------------------------------
  const partyLines = (p) => {
    if (!p) return [];
    const a = p.address ?? {};
    return [
      [p.name, bold, 10],
      p.vat && [`${L.vat}: ${p.vat}`],
      p.companyId && p.companyId !== p.vat && [`${L.regNo}: ${p.companyId}`],
      [a.street, a.additional, a.line].filter(Boolean).join(', ') && [[a.street, a.additional, a.line].filter(Boolean).join(', ')],
      [a.zip, a.city, a.county, a.country].filter(Boolean).join(', ') && [[a.zip, a.city, a.county, a.country].filter(Boolean).join(', ')],
      p.contact?.phone && [`${L.phone}: ${p.contact.phone}`],
      p.contact?.email && [`${L.email}: ${p.contact.email}`],
    ].filter(Boolean);
  };
  const colWidth = (contentWidth - 16) / 2;
  const supplier = partyLines(invoice.supplier);
  if (invoice.payment.accounts[0]?.iban) supplier.push([`IBAN: ${invoice.payment.accounts[0].iban}`]);
  if (invoice.payment.accounts[0]?.bank) supplier.push([`${L.bank}: ${invoice.payment.accounts[0].bank}`]);
  const blocks = [
    [L.supplier, supplier],
    [L.customer, partyLines(invoice.customer)],
  ].map(([label, lines]) => ({
    label,
    lines: lines.flatMap(([value, font = regular, size = 8.5]) =>
      wrap(value, font, size, colWidth - 16).map((line) => [line, font, size]),
    ),
  }));
  const blockHeight = Math.max(...blocks.map((b) => b.lines.length)) * 11.5 + 30;
  blocks.forEach((block, i) => {
    const x = M + i * (colWidth + 16);
    page.drawRectangle({ x, y: y - blockHeight, width: colWidth, height: blockHeight, borderColor: LINE, borderWidth: 0.8 });
    textAt(block.label.toUpperCase(), x + 8, y - 14, { size: 7.5, font: bold, color: MUTED });
    block.lines.forEach(([line, font, size], j) => textAt(line, x + 8, y - 28 - j * 11.5, { size, font }));
  });
  y -= blockHeight + 16;

  // --- Lines --------------------------------------------------------------
  const cols = [
    { key: 'id', label: L.no, width: 24, align: 'left' },
    { key: 'name', label: L.item, width: 0, align: 'left' },
    { key: 'unit', label: L.unit, width: 34, align: 'center' },
    { key: 'quantity', label: L.quantity, width: 50, align: 'right' },
    { key: 'price', label: L.price, width: 66, align: 'right' },
    { key: 'total', label: L.value, width: 72, align: 'right' },
    { key: 'vat', label: L.vatRate, width: 38, align: 'right' },
  ];
  cols[1].width = contentWidth - cols.reduce((sum, c) => sum + c.width, 0);
  const tableHeader = () => {
    page.drawRectangle({ x: M, y: y - 18, width: contentWidth, height: 18, color: FILL });
    let x = M;
    for (const col of cols) {
      textAt(col.label, x + 4, y - 12.5, { size: 7.5, font: bold, color: MUTED, width: col.width - 8, align: col.align });
      x += col.width;
    }
    y -= 18;
  };
  tableHeader();

  const rows = invoice.lines.map((line) => ({
    id: line.id,
    name: [line.name, line.description && line.description !== line.name ? line.description : '', line.note]
      .filter(Boolean)
      .join('\n'),
    unit: UNIT_CODES[line.unitCode] ?? line.unitCode,
    quantity: fmt(line.quantity, 3),
    price: fmt(line.price / (line.baseQuantity || 1), 4),
    total: fmt(line.total),
    vat: line.taxPercent != null ? `${fmt(line.taxPercent, 2)}%` : line.taxCode,
  }));
  for (const allowance of invoice.allowances) {
    rows.push({
      id: '',
      name: `${allowance.charge ? L.charge : L.discount}${allowance.reason ? `: ${allowance.reason}` : ''}`,
      unit: '',
      quantity: '',
      price: '',
      total: fmt(allowance.charge ? allowance.amount : -allowance.amount),
      vat: allowance.taxPercent != null ? `${fmt(allowance.taxPercent, 2)}%` : allowance.taxCode,
    });
  }
  for (const row of rows) {
    const nameLines = wrap(row.name, regular, 8.5, cols[1].width - 8);
    const height = nameLines.length * 11 + 8;
    ensure(height, tableHeader);
    let x = M;
    for (const col of cols) {
      if (col.key === 'name') {
        nameLines.forEach((line, i) => textAt(line, x + 4, y - 12 - i * 11, { size: 8.5, font: i === 0 ? bold : regular }));
      } else {
        textAt(row[col.key], x + 4, y - 12, { size: 8.5, width: col.width - 8, align: col.align });
      }
      x += col.width;
    }
    y -= height;
    page.drawLine({ start: { x: M, y }, end: { x: M + contentWidth, y }, color: LINE, thickness: 0.5 });
  }
  y -= 14;

  // --- VAT breakdown (left) and totals (right) -------------------------------
  const t = invoice.totals;
  const totals = [
    [L.totalLines, t.lines],
    t.allowances ? [L.discounts, -t.allowances] : null,
    t.charges ? [L.charges, t.charges] : null,
    [L.totalNoVat, t.taxExclusive],
    [L.totalVat, invoice.taxTotal],
    [L.totalWithVat, t.taxInclusive],
    t.prepaid ? [L.prepaid, -t.prepaid] : null,
    t.rounding ? [L.rounding, t.rounding] : null,
  ].filter(Boolean);
  const vatRows = invoice.taxSubtotals;
  const sectionHeight = Math.max(totals.length * 14 + 30, vatRows.length * 13 + 30);
  ensure(sectionHeight);
  const top = y;

  const vatWidth = contentWidth * 0.5;
  const vatCols = [
    [L.vatRate, 0.22],
    [L.taxable, 0.28],
    [L.vatAmount, 0.24],
    [L.category, 0.26],
  ];
  page.drawRectangle({ x: M, y: y - 16, width: vatWidth, height: 16, color: FILL });
  let vx = M;
  for (const [label, share] of vatCols) {
    textAt(label, vx + 4, y - 11.5, { size: 7.5, font: bold, color: MUTED, width: vatWidth * share - 8, align: 'right' });
    vx += vatWidth * share;
  }
  vatRows.forEach((sub, i) => {
    const cells = [sub.percent != null ? `${fmt(sub.percent, 2)}%` : '', fmt(sub.taxable), fmt(sub.tax), L.categories[sub.code] ?? sub.code];
    let cx = M;
    vatCols.forEach(([, share], j) => {
      textAt(cells[j], cx + 4, top - 28 - i * 13, { size: 8.5, width: vatWidth * share - 8, align: 'right' });
      cx += vatWidth * share;
    });
  });
  const exemptions = vatRows.filter((sub) => sub.exemption).map((sub) => `${sub.code}: ${sub.exemption}`);
  exemptions.forEach((line, i) =>
    textAt(line, M, top - 32 - vatRows.length * 13 - i * 11, { size: 7.5, color: MUTED }),
  );

  const tx = M + contentWidth * 0.56;
  const tw = contentWidth * 0.44;
  totals.forEach(([label, value], i) => {
    textAt(label, tx, top - 12 - i * 14, { size: 9, color: MUTED });
    textAt(`${fmt(value)} ${invoice.currency}`, tx, top - 12 - i * 14, { size: 9, width: tw, align: 'right' });
  });
  const payY = top - 12 - totals.length * 14 - 8;
  page.drawRectangle({ x: tx - 6, y: payY - 8, width: tw + 6, height: 24, color: FILL });
  textAt(L.payable, tx, payY, { size: 11, font: bold });
  textAt(`${fmt(t.payable)} ${invoice.currency}`, tx, payY, { size: 11, font: bold, width: tw - 4, align: 'right', color: ACCENT });
  y = Math.min(payY - 20, top - 32 - vatRows.length * 13 - exemptions.length * 11) - 10;
  if (invoice.taxInAccounting) {
    textAt(`${L.vatIn} ${invoice.taxInAccounting.currency}: ${fmt(invoice.taxInAccounting.amount)}`, tx, y + 4, { size: 8, color: MUTED });
    y -= 12;
  }

  // --- Payment and notes ----------------------------------------------------------
  const extra = [
    invoice.payment.code && [L.paymentMeans, L.means[invoice.payment.code] ?? invoice.payment.code],
    ...invoice.payment.accounts.map((a) => [L.account, [a.iban, a.name, a.bank].filter(Boolean).join(' · ')]),
    invoice.payment.id && [L.paymentId, invoice.payment.id],
    invoice.payment.terms && [L.terms, invoice.payment.terms],
    invoice.period.start && [L.period, `${date(invoice.period.start)} – ${date(invoice.period.end)}`],
    invoice.delivery.date && [L.delivery, date(invoice.delivery.date)],
    ...invoice.notes.map((note) => [L.note, note]),
  ].filter(Boolean);
  for (const [label, value] of extra) {
    const lines = wrap(value, regular, 8.5, contentWidth - 110);
    ensure(lines.length * 11 + 4);
    textAt(label, M, y, { size: 8, font: bold, color: MUTED });
    lines.forEach((line, i) => textAt(line, M + 110, y - i * 11, { size: 8.5 }));
    y -= lines.length * 11 + 5;
  }

  // --- Footers --------------------------------------------------------------------
  pages.forEach((p, i) => {
    page = p;
    textAt(L.footer, M, 22, { size: 7, color: MUTED });
    textAt(`${i + 1} / ${pages.length}`, M, 22, { size: 7, color: MUTED, width: contentWidth, align: 'right' });
  });

  return doc.save({ useObjectStreams: true });
}
