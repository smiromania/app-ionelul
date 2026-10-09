import path from 'node:path';
import { z } from 'zod';
import en from '../../../src/i18n/locales/en.js';
import ro from '../../../src/i18n/locales/ro.js';
import { invoicePdf } from '../../../src/tools/efactura/pdf.js';
import { checkTotals, extractInvoices, parseEFactura } from '../../../src/tools/efactura/parse.js';
import { read, resolve, write } from '../io.js';

const LANGS = { ro: { messages: ro, intl: 'ro-RO' }, en: { messages: en, intl: 'en-GB' } };

/** Same as the formatters on the e-Factura page. */
function formatters(tag) {
  const cache = new Map();
  const fmt = (value, digits = 2) => {
    if (value == null || Number.isNaN(value)) return '';
    if (!cache.has(digits)) cache.set(digits, new Intl.NumberFormat(tag, { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits }));
    return cache.get(digits).format(value);
  };
  const date = (iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(tag, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  };
  return { fmt, date };
}

const fileBase = (invoice) => `${invoice.credit ? 'nota-credit' : 'factura'}-${invoice.number}`.replace(/[^\p{L}\d._-]+/gu, '_');

/** Invoices in an .xml or an ANAF SPV .zip, parsed; unreadable entries come back with `error`. */
async function load(file) {
  const entries = await extractInvoices(new File([await read(file)], path.basename(file)));
  if (!entries.length) throw new Error(`No invoice XML in ${file}`);
  return entries.map(({ name, xml }) => {
    try {
      return { name, invoice: parseEFactura(xml) };
    } catch (error) {
      return { name, error: error.message === 'not-invoice' ? 'Not a UBL Invoice or CreditNote' : 'Not valid XML' };
    }
  });
}

function summary(invoice) {
  const party = (p) => p && { name: p.name, vat: p.vat, companyId: p.companyId, city: p.address?.city, county: p.address?.county };
  return {
    type: invoice.credit ? 'credit note' : 'invoice',
    number: invoice.number,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    currency: invoice.currency,
    supplier: party(invoice.supplier),
    customer: party(invoice.customer),
    lines: invoice.lines.map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unitCode, price: l.price, total: l.total, vat: l.taxPercent ?? l.taxCode })),
    vat: invoice.taxSubtotals.map((s) => ({ rate: s.percent ?? s.code, taxable: s.taxable, tax: s.tax })),
    totals: invoice.totals,
    payment: invoice.payment.accounts.map((a) => a.iban).filter(Boolean),
  };
}

export function register(server) {
  server.registerTool(
    'efactura_read',
    {
      title: 'Read and check an e-Factura',
      description:
        'Reads a Romanian e-Factura (UBL 2.1 XML, or the .zip downloaded from ANAF SPV) and checks that its totals add up (EN 16931 BR-CO rules). Does not validate against the ANAF schema.',
      inputSchema: {
        file: z.string().describe('.xml or ANAF .zip'),
        full: z.boolean().optional().describe('Return the whole parsed model instead of a summary'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ file, full = false }) => {
      const result = (await load(file)).map(({ name, invoice, error }) => {
        if (error) return { name, error };
        const issues = checkTotals(invoice).map((i) => ({ rule: en.efactura.rules[i.rule], expected: i.expected, actual: i.actual }));
        return { name, totalsOk: !issues.length, issues, ...(full ? { invoice } : summary(invoice)) };
      });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    },
  );

  server.registerTool(
    'efactura_to_pdf',
    {
      title: 'e-Factura to PDF',
      description: 'Turns an e-Factura XML (or every invoice in an ANAF .zip) into a readable A4 PDF.',
      inputSchema: {
        file: z.string().describe('.xml or ANAF .zip'),
        outputDir: z.string().optional().describe('Default: next to the input; files are named factura-<number>.pdf'),
        language: z.enum(['ro', 'en']).optional().describe('Labels and number format (default ro)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, outputDir, language = 'ro', overwrite }) => {
      const { messages, intl } = LANGS[language];
      const labels = { ...en.efactura.inv, ...messages.efactura.inv };
      const { fmt, date } = formatters(intl);
      const dir = outputDir ? resolve(outputDir) : path.dirname(resolve(file));
      const lines = [];
      for (const { name, invoice, error } of await load(file)) {
        if (error) {
          lines.push(`Skipped ${name}: ${error}`);
          continue;
        }
        lines.push(`Wrote ${await write(path.join(dir, `${fileBase(invoice)}.pdf`), await invoicePdf(invoice, labels, fmt, date), { overwrite })}`);
      }
      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );
}
