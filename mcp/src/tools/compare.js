import path from 'node:path';
import { PDFDocument, degrees, rgb } from '@cantoo/pdf-lib';
import { z } from 'zod';
import { PasswordError, changesCsv, compareWords, openDocument, readWords } from '../../../src/tools/pdf-compare/compare.js';
import { kb, read, write } from '../io.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const HEADERS = { types: { added: 'added', removed: 'removed', changed: 'changed' }, columns: ['#', 'Type', 'Page before', 'Page after', 'Before', 'After'] };
const COLORS = { a: rgb(1, 0.27, 0.2), b: rgb(0.24, 0.67, 0) };
const clip = (text) => (text.length > 300 ? `${text.slice(0, 300)}…` : text);

async function open(file, password) {
  const bytes = await read(file);
  const name = path.basename(file);
  try {
    const document_ = await openDocument(new File([bytes], name), password);
    return { ...document_, bytes, password, ...(await readWords(document_).catch(async (error) => {
      await document_.close();
      throw error;
    })) };
  } catch (error) {
    if (error instanceof PasswordError) throw new Error(`${name}: ${error.message.toLowerCase()}`, { cause: error });
    throw error;
  }
}

/** Where a page rotated clockwise by `turn` starts, so that it fills the box at x, y. */
const ORIGIN = { 0: () => [0, 0], 90: (w) => [0, w], 180: (w, h) => [w, h], 270: (w, h) => [h, 0] };

/** Both documents side by side on A4 landscape, their own pages with the changed words tinted. */
async function buildReport(sides, changes) {
  const out = await PDFDocument.create();
  const sources = await Promise.all(sides.map(({ bytes, password }) => PDFDocument.load(bytes, { ...(password != null ? { password } : {}), updateMetadata: false })));
  for (let i = 0; i < Math.max(...sides.map((side) => side.pages)); i++) {
    const sheet = out.addPage([842, 595]);
    for (const [n, key] of ['a', 'b'].entries()) {
      if (i >= sides[n].pages) continue;
      const page = sources[n].getPage(i);
      const crop = page.getCropBox();
      const turn = ((page.getRotation().angle % 360) + 360) % 360;
      const [width, height] = turn % 180 ? [crop.height, crop.width] : [crop.width, crop.height];
      const scale = Math.min(396 / width, 555 / height);
      const left = (n ? 426 : 20) + (396 - width * scale) / 2;
      const bottom = 575 - height * scale;
      // A page with nothing drawn on it can't be embedded.
      if (page.node.Contents()) {
        const [dx, dy] = ORIGIN[turn](crop.width * scale, crop.height * scale);
        const embedded = await out.embedPage(page, { left: crop.x, bottom: crop.y, right: crop.x + crop.width, top: crop.y + crop.height });
        sheet.drawPage(embedded, { x: left + dx, y: bottom + dy, xScale: scale, yScale: scale, rotate: degrees(-turn) });
      }
      sheet.drawRectangle({ x: left, y: bottom, width: width * scale, height: height * scale, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.5 });
      for (const word of changes.flatMap((change) => change[key])) {
        if (word.page !== i) continue;
        for (const { x, y, w, h } of word.boxes)
          sheet.drawRectangle({ x: left + x * width * scale, y: bottom + (1 - y - h) * height * scale, width: w * width * scale, height: h * height * scale, color: COLORS[key], opacity: 0.32 });
      }
    }
  }
  return out.save();
}

export function register(server) {
  server.registerTool(
    'pdf_compare',
    {
      title: 'Compare two PDFs',
      description:
        'Finds the words added, removed and changed between two versions of a PDF (contracts, reports), across the whole document, so text pushed to the next page is not a change. ' +
        'Returns the changes with their pages and how similar the texts are; can also write a PDF with both versions side by side and the changes marked (red before, green after), and a CSV. ' +
        'Compares the text layer: scanned pages are reported, not read.',
      inputSchema: {
        before: z.string().describe('The older PDF'),
        after: z.string().describe('The newer PDF'),
        before_password: z.string().optional(),
        after_password: z.string().optional(),
        ignore_case: z.boolean().optional(),
        ignore_punctuation: z.boolean().optional(),
        report: z.string().optional().describe('Path of a side-by-side PDF to write'),
        csv: z.string().optional().describe('Path of a CSV list of changes to write'),
        limit: z.number().int().min(1).max(1000).optional().describe('Changes to return (default 100); the files hold all of them'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ before, after, before_password, after_password, ignore_case: ignoreCase, ignore_punctuation: ignorePunctuation, report, csv, limit = 100, overwrite }) => {
      const a = await open(before, before_password);
      let b;
      try {
        b = await open(after, after_password);
        if (!a.words.length && !b.words.length) throw new Error('Neither PDF has text to compare (scans?)');
        let result;
        try {
          result = compareWords(a.words, b.words, { ignoreCase, ignorePunctuation });
        } catch (error) {
          if (error.code === 'timeout') throw new Error('The two PDFs are too different to compare', { cause: error });
          throw error;
        }
        const { changes, similarity } = result;
        const count = (type) => changes.filter((change) => change.type === type).length;
        const percent = changes.length ? Math.min(99.9, similarity * 100).toFixed(1) : '100';
        const lines = [`${a.name} (${a.pages} pages) and ${b.name} (${b.pages} pages): ${percent}% the same text, ${changes.length} changes (${count('changed')} changed, ${count('added')} added, ${count('removed')} removed)`];
        for (const side of [a, b]) if (side.scanned.length) lines.push(`No text on ${side.name} pages ${side.scanned.map((page) => page + 1).join(', ')} (blank or scanned): not compared.`);
        if (report) {
          const bytes = await buildReport([a, b], changes);
          lines.push(`Wrote ${await write(report, bytes, { overwrite })}, ${kb(bytes)}`);
        }
        if (csv) lines.push(`Wrote ${await write(csv, new TextEncoder().encode(changesCsv(changes, HEADERS)), { overwrite })}`);
        if (changes.length) lines.push('');
        changes.slice(0, limit).forEach((change, i) => {
          const where = `p. ${change.pageA + 1} / ${change.pageB + 1}`;
          const what = { added: `added "${clip(change.after)}"`, removed: `removed "${clip(change.before)}"`, changed: `"${clip(change.before)}" became "${clip(change.after)}"` }[change.type];
          lines.push(`${i + 1}. ${where}: ${what}`);
        });
        if (changes.length > limit) lines.push(`… and ${changes.length - limit} more`);
        return reply(lines.join('\n'));
      } finally {
        await a.close();
        await b?.close();
      }
    },
  );
}
