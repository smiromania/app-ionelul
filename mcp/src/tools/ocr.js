import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { recognize } from '../../../src/tools/pdf/ocrText.js';
import { decode, resize } from '../images.js';
import { encodePng } from '../png.js';
import { read, resolve, write } from '../io.js';

/** Same languages as the web app; the trained data comes from app.ionelul.com (or IONELUL_TESSERACT_LANG) once and is cached. */
const LANGUAGES = ['eng', 'ron', 'deu', 'fra', 'spa', 'ita', 'hun', 'por', 'nld', 'pol', 'ces', 'bul', 'ukr', 'tur'];
const LANG_PATH = process.env.IONELUL_TESSERACT_LANG ?? 'https://app.ionelul.com/tesseract/lang';
const CACHE = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'app-ionelul-mcp', 'tesseract');
/** Tesseract reads best when text is ~20-40 px tall: small images are scaled up, huge ones down (as in the app). */
const MIN_SIDE = 1800;
const MAX_SIDE = 4000;

let current = null; // { key, worker }

async function workerFor(languages) {
  const key = languages.join('+');
  if (current?.key === key) return current.worker;
  await current?.worker.terminate();
  const { OEM, createWorker } = await import('tesseract.js');
  const worker = await createWorker(languages, OEM.LSTM_ONLY, { langPath: LANG_PATH, cachePath: CACHE, gzip: true });
  current = { key, worker };
  return worker;
}

export function register(server) {
  server.registerTool(
    'ocr_image',
    {
      title: 'OCR: text from images',
      description:
        'Reads the text in JPEG, PNG, WebP, AVIF or JPEG XL images (scans, screenshots, photos of documents) with Tesseract on this machine. ' +
        `Languages: ${LANGUAGES.join(', ')} (combine them, e.g. ["ron","eng"]). Low-confidence guesses are dropped; Romanian ş ţ become ș ț. ` +
        'The first use of a language downloads its model (2-15 MB) from app.ionelul.com and caches it; images never leave this machine.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        languages: z.array(z.enum(LANGUAGES)).min(1).optional().describe('Default ["eng"]'),
        layout: z.enum(['paragraphs', 'lines']).optional().describe('Join lines into paragraphs (default) or keep every line break'),
        output: z.string().optional().describe('Write all the text to this .txt file instead of returning it'),
        overwrite: z.boolean().optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ files, languages = ['eng'], layout = 'paragraphs', output, overwrite }) => {
      const worker = await workerFor(languages);
      const parts = [];
      for (const file of files) {
        let { image } = await decode(await read(file));
        const longest = Math.max(image.width, image.height);
        const scale = longest < MIN_SIDE ? MIN_SIDE / longest : longest > MAX_SIDE ? MAX_SIDE / longest : 1;
        if (scale !== 1) image = await resize(image, Math.round(image.width * scale), Math.round(image.height * scale));
        const png = Object.assign(Buffer.from(encodePng(image.width, image.height, new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength))), {
          width: image.width,
          height: image.height,
        });
        const result = await recognize(worker, png, { romanian: languages.includes('ron') });
        const text = layout === 'lines' ? result.paragraphLines.map((lines) => lines.join('\n')).join('\n\n') : result.paragraphs.join('\n\n');
        const header = files.length > 1 ? `--- ${resolve(file)} (confidence ${Math.round(result.confidence)}%) ---\n` : '';
        parts.push(`${header}${text || '(no text found)'}`);
      }
      const all = parts.join('\n\n');
      if (output) return { content: [{ type: 'text', text: `Wrote ${await write(output, new TextEncoder().encode(all), { overwrite })}` }] };
      return { content: [{ type: 'text', text: all }] };
    },
  );
}
