import path from 'node:path';
import { z } from 'zod';
import { letterDocx, letterPdf } from '../../../src/tools/legal/letterFiles.js';
import { DOCS, LETTER_LANGUAGES, letterText, loadTemplates, missingFields, renderLetter } from '../../../src/tools/legal/letters.js';
import { write } from '../io.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function register(server) {
  server.registerTool(
    'legal_letter',
    {
      title: 'Legal letter',
      description:
        'Writes a ready-to-send letter citing the right articles: GDPR requests (gdprAccess art. 15, gdprRectification art. 16, gdprErasure art. 17, ' +
        'gdprObjection art. 21, gdprPortability art. 20, gdprConsent art. 7(3)), a formalNotice to pay (in Romanian it cites art. 1522 Civil Code and art. 1014 CPC) ' +
        'or a powerOfAttorney, in any of 14 languages, as PDF, .docx or plain text. Fields left empty show as ________ and are listed in the reply.',
      inputSchema: {
        document: z.enum(Object.keys(DOCS)),
        language: z.enum(LETTER_LANGUAGES).optional().describe('Language of the letter; default en'),
        sender: z
          .object({ name: z.string(), address: z.string().optional(), email: z.string().optional(), phone: z.string().optional(), id: z.string().optional().describe('ID document, power of attorney only') })
          .describe('Who writes (the principal, for a power of attorney)'),
        recipient: z.object({ name: z.string(), address: z.string().optional(), email: z.string().optional() }).optional().describe('Not used by powerOfAttorney'),
        place: z.string().optional(),
        date: z.string().regex(DATE).optional().describe('YYYY-MM-DD; default today'),
        fields: z
          .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
          .optional()
          .describe(
            'Document fields: ' +
              Object.entries(DOCS)
                .map(([id, doc]) => `${id}: ${doc.fields.map((f) => `${f.id}${f.type && f.type !== 'text' ? ` (${f.type})` : ''}`).join(', ')}`)
                .join('; ') +
              '. Dates YYYY-MM-DD; check fields true/false; currency is an ISO code.',
          ),
        output: z.string().optional().describe('.pdf, .docx or .txt path; without it the text is returned'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ document, language = 'en', sender, recipient = {}, place, date, fields = {}, output, overwrite }) => {
      const defaults = Object.fromEntries(DOCS[document].fields.filter((f) => f.value !== undefined).map((f) => [f.id, f.value]));
      const values = {
        ...defaults,
        ...fields,
        senderName: sender.name,
        senderAddress: sender.address,
        senderEmail: sender.email,
        senderPhone: sender.phone,
        senderId: sender.id,
        recipientName: recipient.name,
        recipientAddress: recipient.address,
        recipientEmail: recipient.email,
        place,
        date: date ?? new Date().toISOString().slice(0, 10),
      };
      const letter = renderLetter(await loadTemplates(language), document, values, language);
      const missing = missingFields(document, values);
      const note = missing.length ? `Still empty: ${missing.join(', ')}` : null;
      if (!output) return { content: [{ type: 'text', text: [note, letterText(letter)].filter(Boolean).join('\n\n') }] };

      const ext = path.extname(output).toLowerCase();
      const bytes =
        ext === '.pdf' ? await letterPdf(letter, { author: sender.name }) : ext === '.docx' ? letterDocx(letter) : new TextEncoder().encode(letterText(letter));
      const target = await write(output, bytes, { overwrite });
      return { content: [{ type: 'text', text: [`Wrote ${target}`, note].filter(Boolean).join('\n') }] };
    },
  );
}
