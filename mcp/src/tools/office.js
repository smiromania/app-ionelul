import path from 'node:path';
import { z } from 'zod';
import { docxToPdf } from '../../../src/tools/office/docxPdf.js';
import { parseDocx } from '../../../src/tools/office/docx.js';
import { parseXlsx } from '../../../src/tools/office/xlsx.js';
import { xlsxToPdf } from '../../../src/tools/office/xlsxPdf.js';
import { parseOdp } from '../../../src/tools/pptx/odp.js';
import { parsePptx } from '../../../src/tools/pptx/parse.js';
import { deckToPdf } from '../../../src/tools/pptx/pdf.js';
import { besides, kb, read, write } from '../io.js';

async function convert(bytes, ext, { pageNumbers, gridlines, includeHidden }) {
  switch (ext) {
    case '.docx': {
      const docx = parseDocx(bytes);
      return { pdf: await docxToPdf(docx, { pageNumbers }), warnings: docx.warnings };
    }
    case '.xlsx': {
      const book = parseXlsx(bytes);
      const { bytes: pdf, truncated } = await xlsxToPdf(book, { gridlines });
      return { pdf, warnings: [...book.warnings, ...(truncated ? ['truncated'] : [])] };
    }
    case '.pptx':
    case '.odp': {
      const deck = ext === '.odp' ? parseOdp(bytes) : parsePptx(bytes);
      return { pdf: await deckToPdf(deck, { includeHidden }), warnings: deck.warnings ?? [] };
    }
    default:
      throw new Error(`Unsupported file type ${ext || '(none)'}: use .docx, .xlsx, .pptx or .odp`);
  }
}

export function register(server) {
  server.registerTool(
    'office_to_pdf',
    {
      title: 'Word, Excel or PowerPoint to PDF',
      description:
        'Converts .docx, .xlsx, .pptx or .odp to PDF without Office installed. Layout is redrawn, so it is close to but not identical with Office output; GIF/WebP/BMP pictures show as placeholders.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('Default: <name>.pdf next to the input'),
        pageNumbers: z.boolean().optional().describe('Word: number the pages (default false)'),
        gridlines: z.boolean().optional().describe('Excel: draw cell gridlines (default true)'),
        includeHidden: z.boolean().optional().describe('PowerPoint: include hidden slides (default false)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, output, pageNumbers = false, gridlines = true, includeHidden = false, overwrite }) => {
      const { pdf, warnings } = await convert(await read(file), path.extname(file).toLowerCase(), { pageNumbers, gridlines, includeHidden });
      const target = await write(output ?? besides(file, '', '.pdf'), pdf, { overwrite });
      const notes = warnings.length ? `\nNot fully converted: ${warnings.join(', ')}` : '';
      return { content: [{ type: 'text', text: `Wrote ${target}, ${kb(pdf)}${notes}` }] };
    },
  );
}
