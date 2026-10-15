import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { PDFDocument } from '@cantoo/pdf-lib';
import { z } from 'zod';
import en from '../../../src/i18n/locales/en.js';
import { buildPdf } from '../../../src/tools/pdf/build.js';
import { fillForm, readForm } from '../../../src/tools/pdf/forms.js';
import { chunk, parseRanges } from '../../../src/tools/pdf/ranges.js';
import { buildSheets, buildXlsx, toCsv } from '../../../src/tools/pdf/sheets.js';
import { extractTables } from '../../../src/tools/pdf/toExcel.js';
import { pdfToWord } from '../../../src/tools/pdf/toWord.js';
import { DECODABLE, decode, encode, sniff } from '../images.js';
import { besides, kb, read, resolve, write } from '../io.js';

const password = z.string().optional().describe('Password of an encrypted PDF');
const overwrite = z.boolean().optional().describe('Replace the output file if it exists');

async function open(file, pass) {
  const bytes = await read(file);
  const doc = await PDFDocument.load(bytes, { ...(pass != null ? { password: pass } : {}), updateMetadata: false });
  return { bytes, doc };
}

/** One workspace source plus the pages picked from it (see src/tools/pdf/build.js). */
async function source(file, pass, spec) {
  const { bytes, doc } = await open(file, pass);
  const total = doc.getPageCount();
  const numbers = spec ? parseRanges(spec, total)?.flat() : Array.from({ length: total }, (_, i) => i + 1);
  if (!numbers) throw new Error(`Invalid page ranges "${spec}" for ${file} (${total} pages)`);
  const id = randomUUID();
  return {
    source: { id, kind: 'pdf', bytes, password: pass, name: path.basename(file) },
    pages: numbers.map((n) => ({ key: `${id}:${n}`, sourceId: id, index: n - 1, rotation: 0 })),
    total,
    doc,
  };
}

const done = (text) => ({ content: [{ type: 'text', text }] });

export function register(server) {
  server.registerTool(
    'pdf_info',
    {
      title: 'PDF info',
      description: 'Page count, page sizes, metadata, encryption and form fields of a PDF.',
      inputSchema: { file: z.string().describe('Path to the PDF'), password },
      annotations: { readOnlyHint: true },
    },
    async ({ file, password: pass }) => {
      const bytes = await read(file);
      const encrypted = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }).then((d) => d.isEncrypted);
      const { doc } = await open(file, pass);
      const sizes = doc.getPages().map((page) => {
        const { width, height } = page.getSize();
        return `${Math.round(width)}x${Math.round(height)}`;
      });
      const { fields } = await readForm(bytes, pass);
      const info = {
        pages: doc.getPageCount(),
        pageSizesPt: [...new Set(sizes)],
        encrypted,
        title: doc.getTitle() ?? '',
        author: doc.getAuthor() ?? '',
        subject: doc.getSubject() ?? '',
        keywords: doc.getKeywords() ?? '',
        producer: doc.getProducer() ?? '',
        formFields: fields.length,
        size: kb(bytes),
      };
      return done(JSON.stringify(info, null, 2));
    },
  );

  server.registerTool(
    'pdf_merge',
    {
      title: 'Merge PDFs',
      description: 'Joins PDFs into one, in the order given. Each input can pick its pages ("1-3, 5, 8-").',
      inputSchema: {
        files: z
          .array(z.object({ file: z.string(), pages: z.string().optional().describe('Page ranges, e.g. "1-3, 5, 8-"'), password }))
          .min(1),
        output: z.string().describe('Path of the merged PDF'),
        overwrite,
      },
    },
    async ({ files, output, overwrite: replace }) => {
      const parts = [];
      for (const item of files) parts.push(await source(item.file, item.password, item.pages));
      const bytes = await buildPdf(parts.flatMap((p) => p.pages), new Map(parts.map((p) => [p.source.id, p.source])));
      const target = await write(output, bytes, { overwrite: replace });
      return done(`Wrote ${target}: ${parts.reduce((n, p) => n + p.pages.length, 0)} pages, ${kb(bytes)}`);
    },
  );

  server.registerTool(
    'pdf_split',
    {
      title: 'Split PDF',
      description: 'Splits a PDF into several files: one per range ("1-3, 4-6") or every N pages.',
      inputSchema: {
        file: z.string(),
        ranges: z.string().optional().describe('Comma-separated groups, each becomes a file, e.g. "1-3, 4, 5-"'),
        every: z.number().int().min(1).optional().describe('Pages per file, when no ranges are given (default 1)'),
        outputDir: z.string().optional().describe('Folder for the parts (default: next to the input)'),
        password,
        overwrite,
      },
    },
    async ({ file, ranges, every, outputDir, password: pass, overwrite: replace }) => {
      const { source: src, total } = await source(file, pass);
      const groups = ranges ? parseRanges(ranges, total) : chunk(Array.from({ length: total }, (_, i) => i + 1), every ?? 1);
      if (!groups) throw new Error(`Invalid page ranges "${ranges}" (${total} pages)`);
      const sources = new Map([[src.id, src]]);
      const base = path.parse(resolve(file)).name;
      const dir = outputDir ? resolve(outputDir) : path.dirname(resolve(file));
      const written = [];
      for (const group of groups) {
        const pages = group.map((n) => ({ key: `${n}`, sourceId: src.id, index: n - 1, rotation: 0 }));
        const label = group.length > 1 ? `${group[0]}-${group.at(-1)}` : `${group[0]}`;
        written.push(await write(path.join(dir, `${base}-${label}.pdf`), await buildPdf(pages, sources), { overwrite: replace }));
      }
      return done(`Wrote ${written.length} files:\n${written.join('\n')}`);
    },
  );

  server.registerTool(
    'pdf_organize',
    {
      title: 'Reorder, rotate or delete PDF pages',
      description:
        'Builds a new PDF from the pages listed, in that order (pages left out are deleted), optionally rotating some of them.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('Default: <name>-organized.pdf next to the input'),
        pages: z.string().optional().describe('New page order, e.g. "3, 1-2, 5-" (default: all pages)'),
        rotate: z.union([z.literal(90), z.literal(180), z.literal(270)]).optional().describe('Clockwise rotation in degrees'),
        rotatePages: z.string().optional().describe('Original page numbers to rotate (default: all)'),
        password,
        overwrite,
      },
    },
    async ({ file, output, pages: spec, rotate, rotatePages, password: pass, overwrite: replace }) => {
      const { source: src, pages, total } = await source(file, pass, spec);
      if (rotate) {
        const which = rotatePages ? new Set(parseRanges(rotatePages, total)?.flat()) : null;
        for (const page of pages) if (!which || which.has(page.index + 1)) page.rotation = rotate;
      }
      const bytes = await buildPdf(pages, new Map([[src.id, src]]));
      const target = await write(output ?? besides(file, '-organized'), bytes, { overwrite: replace });
      return done(`Wrote ${target}: ${pages.length} pages, ${kb(bytes)}`);
    },
  );

  server.registerTool(
    'pdf_edit',
    {
      title: 'Watermark, number, protect or unlock a PDF',
      description:
        'Adds a text watermark and/or page numbers, sets metadata, and protects with a password. With `password` and no `protect`, the output is an unlocked copy.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('Default: <name>-edited.pdf next to the input'),
        password,
        watermark: z
          .object({
            text: z.string(),
            size: z.number().optional().describe('Font size in pt (default 48)'),
            opacity: z.number().min(0).max(100).optional().describe('Percent (default 25)'),
            angle: z.number().optional().describe('Degrees counter-clockwise (default 45)'),
            color: z.string().regex(/^#[0-9a-f]{6}$/i).optional().describe('Hex, default #d22c2c'),
            position: z.enum(['center', 'top', 'bottom', 'tile']).optional(),
          })
          .optional(),
        pageNumbers: z
          .object({
            format: z.string().optional().describe('Uses {n} and {total}, default "{n}"'),
            position: z.enum(['bottom-center', 'bottom-left', 'bottom-right', 'top-center', 'top-left', 'top-right']).optional(),
            start: z.number().int().optional().describe('First number (default 1)'),
            from: z.number().int().min(1).optional().describe('First page to number (default 1)'),
            size: z.number().optional(),
            color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
          })
          .optional(),
        metadata: z
          .object({ title: z.string().optional(), author: z.string().optional(), subject: z.string().optional(), keywords: z.string().optional() })
          .optional()
          .describe('Replaces the document info; fields left out are cleared'),
        protect: z
          .object({
            userPassword: z.string().min(4),
            printing: z.boolean().optional().describe('Default true'),
            copying: z.boolean().optional().describe('Default false'),
            modifying: z.boolean().optional().describe('Default false'),
          })
          .optional(),
        overwrite,
      },
    },
    async ({ file, output, password: pass, watermark, pageNumbers, metadata, protect, overwrite: replace }) => {
      const { source: src, pages, doc } = await source(file, pass);
      const edits = {
        metadata: metadata ?? { title: doc.getTitle(), author: doc.getAuthor(), subject: doc.getSubject(), keywords: doc.getKeywords() },
      };
      if (watermark) edits.watermark = { size: 48, opacity: 25, angle: 45, color: '#d22c2c', position: 'center', ...watermark, pages: 'all' };
      if (pageNumbers) edits.numbers = { format: '{n}', position: 'bottom-center', start: 1, from: 1, size: 11, margin: 28, color: '#333333', ...pageNumbers };
      if (protect) {
        edits.protect = {
          userPassword: protect.userPassword,
          // Random owner password, so the permissions bind whoever knows the user password.
          ownerPassword: randomUUID(),
          permissions: {
            printing: protect.printing === false ? false : 'highResolution',
            copying: !!protect.copying,
            modifying: !!protect.modifying,
            annotating: !!protect.modifying,
            fillingForms: true,
            contentAccessibility: true,
            documentAssembly: !!protect.modifying,
          },
        };
      }
      const bytes = await buildPdf(pages, new Map([[src.id, src]]), edits);
      const target = await write(output ?? besides(file, '-edited'), bytes, { overwrite: replace });
      return done(`Wrote ${target}: ${pages.length} pages, ${kb(bytes)}${protect ? ', password protected' : ''}`);
    },
  );

  server.registerTool(
    'pdf_form_read',
    {
      title: 'Read PDF form fields',
      description: 'Lists the fillable (AcroForm) fields of a PDF with their type, current value and options.',
      inputSchema: { file: z.string(), password },
      annotations: { readOnlyHint: true },
    },
    async ({ file, password: pass }) => {
      const { fields } = await readForm(await read(file), pass);
      if (!fields.length) return done('No fillable fields (flat or XFA-only form).');
      return done(JSON.stringify(fields, null, 2));
    },
  );

  server.registerTool(
    'pdf_form_fill',
    {
      title: 'Fill a PDF form',
      description: 'Writes values into fillable fields (names from pdf_form_read). Diacritics are supported.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('Default: <name>-filled.pdf next to the input'),
        values: z.record(z.string(), z.union([z.string(), z.boolean(), z.number()])).describe('Field name -> value; checkboxes take true/false'),
        flatten: z.boolean().optional().describe('Make the values part of the page (default true)'),
        password,
        overwrite,
      },
    },
    async ({ file, output, values, flatten = true, password: pass, overwrite: replace }) => {
      const bytes = await fillForm(await read(file), pass, values, { flatten });
      const target = await write(output ?? besides(file, '-filled'), bytes, { overwrite: replace });
      return done(`Wrote ${target}, ${kb(bytes)}`);
    },
  );

  server.registerTool(
    'pdf_to_excel',
    {
      title: 'PDF to Excel',
      description:
        'Finds tables in a PDF from its text layout and writes them to .xlsx (or .csv). Works on statements, price lists and reports; not on scans.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('.xlsx or .csv; default <name>.xlsx next to the input'),
        layout: z.enum(['page', 'table']).optional().describe('One sheet per page (default) or per table'),
        numbers: z.enum(['auto', 'comma', 'dot', 'text']).optional().describe('Number format: auto, 1.234,56 (comma), 1,234.56 (dot) or keep as text'),
        includeText: z.boolean().optional().describe('Keep text outside tables (page layout only, default true)'),
        password,
        overwrite,
      },
    },
    async ({ file, output, layout = 'page', numbers = 'auto', includeText = true, password: pass, overwrite: replace }) => {
      const { pages, hasText } = await extractTables(await read(file), { password: pass });
      if (!hasText) throw new Error('The PDF has no text layer (scanned?), so there is nothing to extract');
      const s = en.pdfToExcel;
      const sheets = buildSheets(pages, layout, { text: includeText, numbers }, { page: s.sheetPage, table: s.sheetTable });
      if (!sheets.length) throw new Error('No tables found');
      const target = output ?? besides(file, '', '.xlsx');
      const csv = /\.csv$/i.test(target);
      const bytes = csv ? new TextEncoder().encode(toCsv(sheets.flatMap((sheet) => sheet.rows))) : buildXlsx(sheets);
      const written = await write(target, bytes, { overwrite: replace });
      return done(`Wrote ${written}: ${csv ? `${sheets.reduce((n, sh) => n + sh.rows.length, 0)} rows` : `${sheets.length} sheets`}`);
    },
  );

  server.registerTool(
    'pdf_to_word',
    {
      title: 'PDF to Word',
      description:
        'Rebuilds the text of a PDF as an editable .docx: paragraphs, headings, bold and italic. Tables and columns come out as paragraphs; scanned pages are skipped.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('Default: <name>.docx next to the input'),
        password,
        overwrite,
      },
    },
    async ({ file, output, password: pass, overwrite: replace }) => {
      let bytes = await read(file);
      // pdfToWord expects an unlocked PDF.
      if (pass != null) {
        const { source: src, pages } = await source(file, pass);
        bytes = await buildPdf(pages, new Map([[src.id, src]]));
      }
      const docx = await pdfToWord(bytes, { mode: 'text', ocr: false, languages: 'eng', title: path.parse(file).name });
      const target = await write(output ?? besides(file, '', '.docx'), docx, { overwrite: replace });
      return done(`Wrote ${target}, ${kb(docx)}`);
    },
  );

  server.registerTool(
    'pdf_sign',
    {
      title: 'Sign or stamp a PDF',
      description:
        'Places a signature, stamp or logo image (a transparent PNG works best; JPEG, WebP, AVIF and JPEG XL too) on chosen pages, at a corner or at exact millimetres, keeping its proportions. ' +
        'This is a visible signature, not a cryptographic (digital certificate) one.',
      inputSchema: {
        file: z.string().describe('Path to the PDF'),
        image: z.string().describe('Signature or stamp image'),
        pages: z.string().optional().describe('Page ranges, e.g. "1, 3-5"; default the last page'),
        position: z.enum(['bottom-right', 'bottom-left', 'bottom-center', 'top-right', 'top-left', 'top-center', 'center']).optional().describe('Default bottom-right'),
        xMM: z.number().optional().describe('Left edge from the page’s left, in mm (instead of position)'),
        yMM: z.number().optional().describe('Bottom edge from the page’s bottom, in mm'),
        widthMM: z.number().min(5).max(500).optional().describe('Default 50'),
        marginMM: z.number().min(0).max(100).optional().describe('Distance from the edges for `position` (default 15)'),
        password,
        output: z.string().optional().describe('Default: <name>-signed.pdf'),
        overwrite,
      },
    },
    async ({ file, image, pages, position = 'bottom-right', xMM, yMM, widthMM = 50, marginMM = 15, password: pass, output, overwrite: replace }) => {
      const { doc } = await open(file, pass);
      let bytes = await read(image);
      let type = sniff(bytes);
      if (type !== 'png' && type !== 'jpeg') {
        if (!DECODABLE.includes(type)) throw new Error('The image must be PNG, JPEG, WebP, AVIF or JPEG XL');
        bytes = await encode((await decode(bytes)).image, 'png');
        type = 'png';
      }
      const embedded = type === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      const total = doc.getPageCount();
      const numbers = pages ? parseRanges(pages, total)?.flat() : [total];
      if (!numbers?.length) throw new Error(`Invalid page ranges "${pages}" (${total} pages)`);
      const mm = 72 / 25.4;
      const w = widthMM * mm;
      const h = (w * embedded.height) / embedded.width;
      const m = marginMM * mm;
      for (const n of numbers) {
        const page = doc.getPage(n - 1);
        const { width: pw, height: ph } = page.getSize();
        let x;
        let y;
        if (xMM != null || yMM != null) {
          x = (xMM ?? 0) * mm;
          y = (yMM ?? 0) * mm;
        } else {
          const [v, hz] = position === 'center' ? ['center', 'center'] : position.split('-');
          x = hz === 'left' ? m : hz === 'right' ? pw - m - w : (pw - w) / 2;
          y = v === 'bottom' ? m : v === 'top' ? ph - m - h : (ph - h) / 2;
        }
        page.drawImage(embedded, { x, y, width: w, height: h });
      }
      const pdf = await doc.save();
      const target = await write(output ?? besides(file, '-signed'), pdf, { overwrite: replace });
      return done(`Wrote ${target}: signed page(s) ${numbers.join(', ')}, ${kb(pdf)}`);
    },
  );
}
