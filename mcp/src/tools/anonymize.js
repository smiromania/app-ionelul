import path from 'node:path';
import { z } from 'zod';
import labels from 'anonymizer-labels';
import { OFF_BY_DEFAULT, TYPES, applyToText, detect, fold, groupSpans, replacer } from '../../../src/tools/anonymize/detect.js';
import { docxBytes, docxFromBytes } from '../../../src/tools/anonymize/documents.js';
import { besides, read, write } from '../io.js';

const KINDS = TYPES.filter((type) => type !== 'custom');
const csvCell = (value) => (/[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export function register(server) {
  server.registerTool(
    'document_anonymize',
    {
      title: 'Anonymize a document',
      description:
        'Finds personal data in a .docx or text file (or in `text`) and replaces it: names after titles and court roles (Mr., Frau, domnul, reclamantul…), ' +
        'addresses, national ID numbers checked by their control digit (CNP, PESEL, EGN, TC Kimlik, DNI/NIE, codice fiscale, NIR, SSN, NINO, rodné číslo), ' +
        'ID card and passport numbers, dates of birth, e-mails, phones, IBANs and cards, licence plates and IPs; companies and places on request. ' +
        'The same person always gets the same label ([Person 1]). Word files keep their formatting; author fields are cleared. ' +
        'Rules only (no AI model), so names with no title before them are found only when they also appear after one, or via `terms`. ' +
        'The originals are never returned: only counts, so the result can be shown to a model safely. Run it before reading a confidential file.',
      inputSchema: {
        file: z.string().optional().describe('A .docx, .txt, .md, .csv or other text file'),
        text: z.string().optional().describe('Or the text itself'),
        style: z.enum(['label', 'initials', 'mask']).optional().describe('label: [Person 1] (default); initials: P.I. for names; mask: █████'),
        hide: z.array(z.enum(KINDS)).optional().describe(`Kinds to hide; default all but ${OFF_BY_DEFAULT.join(' and ')}`),
        terms: z.array(z.string()).optional().describe('Words or phrases to hide everywhere too (names, nicknames, case numbers)'),
        keep: z.array(z.string()).optional().describe('Found values to leave as they are (e.g. the court, the lawyer)'),
        language: z.enum(Object.keys(labels)).optional().describe('Language of the labels ([Persoana 1], [Person 1]...); default en'),
        output: z.string().optional().describe('Where to write the result; default <name>-anonymized next to the input'),
        key_output: z.string().optional().describe('Also write a CSV key (label -> original) here, to reverse it later. Keep it apart from the document.'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, text, style = 'label', hide, terms = [], keep = [], language = 'en', output, key_output, overwrite }) => {
      if ((file === undefined) === (text === undefined)) throw new Error('Pass exactly one of file or text');
      const ext = file ? path.extname(file).toLowerCase() : '.txt';
      if (['.doc', '.odt', '.pdf', '.rtf'].includes(ext)) throw new Error(`${ext} is not supported here: save it as .docx or text first (PDFs: use the web app, which redacts them)`);
      const bytes = file ? await read(file) : null;
      const doc = ext === '.docx' ? docxFromBytes(bytes, path.basename(file)) : { kind: 'text', text: text ?? new TextDecoder().decode(bytes) };

      const shown = new Set(hide ?? KINDS.filter((type) => !OFF_BY_DEFAULT.includes(type)));
      const kept = new Set(keep.map((value) => fold(value.trim())));
      const spans = detect(doc.text, { terms }).filter((span) => (shown.has(span.type) || span.type === 'custom') && !kept.has(fold(span.text)));
      const groups = groupSpans(spans);
      const replace = replacer(groups, style, labels[language]);

      const counts = {};
      for (const group of groups) counts[group.type] = (counts[group.type] ?? 0) + 1;
      const summary = `Hid ${spans.length} mention(s) of ${groups.length} item(s)${groups.length ? `: ${Object.entries(counts).map(([type, n]) => `${n} ${type}`).join(', ')}` : ''}.`;
      const lines = [summary];

      if (key_output) {
        const rows = [['replacement', 'original', 'type', 'mentions']];
        for (const group of groups) rows.push([replace(spans.find((span) => span.key === group.key)), [...group.variants].join(' | '), group.type, String(group.count)]);
        const target = await write(key_output, new TextEncoder().encode(`\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\n')}`), { overwrite });
        lines.push(`Key written to ${target}`);
      }

      if (doc.kind === 'docx') {
        const target = await write(output ?? besides(file, '-anonymized'), docxBytes(doc, spans, replace), { overwrite });
        lines.push(`Wrote ${target}`);
        return { content: [{ type: 'text', text: lines.join('\n') }] };
      }
      const result = applyToText(doc.text, spans, replace);
      if (!output && !file) return { content: [{ type: 'text', text: lines.join('\n') }, { type: 'text', text: result }] };
      const target = await write(output ?? besides(file, '-anonymized'), new TextEncoder().encode(result), { overwrite });
      lines.push(`Wrote ${target}`);
      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );
}
