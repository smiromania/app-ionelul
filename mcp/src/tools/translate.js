import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { fromChunks, toChunks } from '../../../src/tools/translate/client.js';
import { LANGUAGES, SIZES, detectLanguage, route, routeSize } from '../../../src/tools/translate/languages.js';
import { runSteps } from '../../../src/tools/translate/run.js';
import { besides, resolve, write } from '../io.js';
import { pipeline, transformers } from '../transformers.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const TEXT_FILES = ['.txt', '.md', '.srt', '.vtt', '.csv'];
/** Longer translations are left in the file only. */
const MAX_REPLY = 20000;

export function register(server) {
  server.registerTool(
    'translate',
    {
      title: 'Translate text offline',
      description:
        `Translates text or a text file (${TEXT_FILES.join(', ')}) between ${LANGUAGES.join(', ')} with OPUS-MT and M2M100 AI models, on this machine. ` +
        'Lines, paragraphs and subtitle timings are kept. The source language is detected when left out. ' +
        `The first call installs Transformers.js with ONNX Runtime (about 450 MB); each model is downloaded once (OPUS-MT about ${SIZES.opus} MB, M2M100 about ${SIZES.m2m} MB).`,
      inputSchema: {
        text: z.string().optional().describe('Text to translate, instead of a file'),
        file: z.string().optional(),
        from: z.enum(LANGUAGES).optional().describe('Default: detected'),
        to: z.enum(LANGUAGES),
        output: z.string().optional().describe('For a file, default <name>.<to><ext> next to it'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ text, file, from, to, output, overwrite }) => {
      if ((text === undefined) === (file === undefined)) throw new Error('Pass text or file, not both');
      if (file && !TEXT_FILES.includes(path.extname(file).toLowerCase())) throw new Error(`Only ${TEXT_FILES.join(', ')} files can be translated`);
      const source = text ?? (await readFile(resolve(file), 'utf8'));
      const language = from ?? detectLanguage(source);
      if (!language) throw new Error('Could not tell the language of the text: pass `from`');
      if (language === to) throw new Error(`The text is already in ${to}${from ? '' : ' (detected)'}`);

      const steps = route(language, to);
      const { Tensor } = await transformers();
      const { chunks, lines } = toChunks(source, language);
      const translated = fromChunks(await runSteps(chunks, steps, { getPipeline: (model) => pipeline('translation', model, { dtype: 'q8' }), Tensor }), lines);

      const via = steps.map((step) => step.model.replace(/^.*\//, '')).join(' then ');
      const head = `${language}${from ? '' : ' (detected)'} to ${to} with ${via} (${routeSize(steps)} MB of models)`;
      const target = output ?? (file ? besides(file, `.${to}`) : null);
      if (!target) return reply(`${head}\n\n${translated}`);
      const written = await write(target, new TextEncoder().encode(translated), { overwrite });
      const body = translated.length > MAX_REPLY ? `${translated.slice(0, MAX_REPLY)}\n[… the rest is in the file]` : translated;
      return reply(`Wrote ${written}: ${head}\n\n${body}`);
    },
  );
}
