import { z } from 'zod';
import labels from 'invoice-labels';
import { LOCALE_INFO } from '../../../src/i18n/locales.js';
import { computeTotals } from '../../../src/tools/invoice/totals.js';
import { invoicePdf } from '../../../src/tools/invoice/pdf.js';
import { sniff } from '../images.js';
import { kb, read, write } from '../io.js';

const text = z.string().optional();
const party = z.object({
  name: z.string(),
  taxId: text.describe('VAT / tax number, e.g. "RO12345678"'),
  regNo: text.describe('Trade register number, e.g. "J40/123/2020"'),
  address: text,
  email: text,
  phone: text,
  bank: text.describe('Seller only'),
  iban: text.describe('Seller only'),
});

export function register(server) {
  server.registerTool(
    'invoice_to_pdf',
    {
      title: 'Invoice PDF',
      description:
        'Makes an A4 invoice, proforma or quote PDF: seller and buyer, dates, line items with VAT rates, totals with VAT per rate (rounded per rate, as accountants check them), ' +
        'payment details, notes and an optional PNG/JPEG logo. Labels and number/date formats in 14 languages. Not an e-Factura (no XML is made).',
      inputSchema: {
        kind: z.enum(['invoice', 'proforma', 'quote']).optional().describe('Default invoice'),
        number: z.string(),
        issueDate: z.string().describe('YYYY-MM-DD'),
        dueDate: z.string().optional().describe('YYYY-MM-DD'),
        currency: z.string().optional().describe('e.g. RON, EUR (default RON)'),
        seller: party,
        buyer: party,
        items: z.array(z.object({ description: z.string(), qty: z.number(), price: z.number().describe('Unit price without VAT'), vat: z.number().optional().describe('VAT % (default 21)') })).min(1),
        notes: text,
        logo: z.string().optional().describe('PNG or JPEG file'),
        lang: z.enum(Object.keys(labels)).optional().describe('Labels and formats (default en)'),
        output: z.string().describe('PDF path'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ kind = 'invoice', number, issueDate, dueDate = '', currency = 'RON', seller, buyer, items, notes = '', logo, lang = 'en', output, overwrite }) => {
      const L = labels[lang];
      const intl = LOCALE_INFO[lang].intl;
      const money = new Intl.NumberFormat(intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const dates = new Intl.DateTimeFormat(intl, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
      for (const date of [issueDate, dueDate].filter(Boolean)) if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Dates are YYYY-MM-DD (got "${date}")`);
      let logoData = null;
      if (logo) {
        const bytes = await read(logo);
        const type = sniff(bytes);
        if (type !== 'png' && type !== 'jpeg') throw new Error('The logo must be a PNG or JPEG');
        logoData = { bytes, type: `image/${type}` };
      }
      const blank = { name: '', taxId: '', regNo: '', address: '', email: '', phone: '', bank: '', iban: '' };
      const data = {
        title: L[kind],
        number,
        issueDate,
        dueDate,
        currency,
        seller: { ...blank, ...seller },
        buyer: { ...blank, ...buyer },
        items: items.map((item) => ({ vat: 21, ...item })),
        notes,
        logo: logoData,
      };
      const pdf = await invoicePdf(data, L, (n) => money.format(n), (iso) => dates.format(new Date(`${iso}T00:00:00Z`)));
      const totals = computeTotals(data.items);
      const target = await write(output, pdf, { overwrite });
      return {
        content: [
          {
            type: 'text',
            text: `Wrote ${target}, ${kb(pdf)}\nWithout VAT: ${money.format(totals.net)} ${currency}\n${totals.breakdown.map((row) => `VAT ${row.rate}% on ${money.format(row.base)}: ${money.format(row.vat)}`).join('\n')}\nTotal: ${money.format(totals.total)} ${currency}`,
          },
        ],
      };
    },
  );
}
