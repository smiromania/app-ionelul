import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { toSrt, toVtt } from '../../../src/tools/speech/subtitles.js';
import { detectLanguage } from '../../../src/tools/translate/languages.js';
import { CONFIG_URL, FILES, INDEXER_URL, LANGUAGES, TOTAL_BYTES, VOICES, styleUrl } from '../../../src/tools/voice/model.js';
import { TAGS, parseScript } from '../../../src/tools/voice/script.js';
import { speak, styleTensors } from '../../../src/tools/voice/speak.js';
import { besides, resolve, write } from '../io.js';
import { cachedJson, cachedModel, loadOrt, progress } from '../models.js';
import { checkTarget, saveSound } from '../sound.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const DIR = 'voice';
const STEPS = { fast: 5, balanced: 8, best: 16 };
const MAX_CHARS = 20000;
const SUBTITLES = { srt: toSrt, vtt: toVtt };

let engine = null;
function getEngine() {
  engine ??= (async () => {
    const ort = await loadOrt();
    const [config, indexer] = await Promise.all([cachedJson(CONFIG_URL, DIR), cachedJson(INDEXER_URL, DIR)]);
    const models = {};
    for (const [key, file] of Object.entries(FILES)) models[key] = await ort.InferenceSession.create(await cachedModel(file, DIR));
    const styles = {};
    const getStyle = async (voice) => (styles[voice] ??= styleTensors(ort, await cachedJson(styleUrl(voice), DIR)));
    return { ort, config, indexer, models, getStyle };
  })();
  engine.catch(() => (engine = null));
  return engine;
}

export function register(server) {
  server.registerTool(
    'text_to_speech',
    {
      title: 'Text to speech',
      description:
        `Reads text aloud into a sound file with natural AI voices (Supertonic 3), on this machine. Languages: ${LANGUAGES.join(', ')}. ` +
        'Voices F1-F5 (female) and M1-M5 (male); a line starting with a voice in brackets, like "[M2] Hello", switches the speaker, for dialogues. ' +
        `${TAGS.map((tag) => `<${tag}>`).join(', ')} in the text make that sound. ` +
        'Writes WAV, MP3, M4A, FLAC or OGG by the output extension, and SRT or WebVTT subtitles on request. Needs ffmpeg. ' +
        `The first call installs ONNX Runtime (about 113 MB) and downloads the model (${Math.round(TOTAL_BYTES / 1e6)} MB) into the cache. ` +
        'The model’s licence (OpenRAIL-M) forbids harmful uses such as impersonating people; say that the voice is AI-made where listeners could be misled.',
      inputSchema: {
        text: z.string().optional().describe(`Text to read, instead of a file; at most ${MAX_CHARS} characters`),
        file: z.string().optional().describe('A .txt or .md file to read'),
        output: z.string().optional().describe('Default <file>.mp3 next to the file; required with text'),
        language: z.enum(LANGUAGES).optional().describe('Default: detected from the text, else en'),
        voice: z.enum(VOICES).optional().describe('Default F1'),
        speed: z.number().min(0.7).max(1.6).optional().describe('Default 1'),
        pause: z.number().min(0).max(2).optional().describe('Seconds between paragraphs and long sentences (default 0.3)'),
        quality: z.enum(Object.keys(STEPS)).optional().describe('Default balanced; best takes twice as long'),
        subtitles: z.enum(Object.keys(SUBTITLES)).optional().describe('Also write subtitles next to the sound'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ text, file, output, language, voice = 'F1', speed = 1, pause = 0.3, quality = 'balanced', subtitles, overwrite }, extra) => {
      if ((text === undefined) === (file === undefined)) throw new Error('Pass text or file, not both');
      if (file && !['.txt', '.md'].includes(path.extname(file).toLowerCase())) throw new Error('Only .txt and .md files can be read');
      if (!file && !output) throw new Error('Pass output: the sound file to write');
      const source = text ?? (await readFile(resolve(file), 'utf8'));
      if (source.length > MAX_CHARS) throw new Error(`The text has ${source.length} characters; at most ${MAX_CHARS} can be read in one go`);
      const target = output ? resolve(output) : besides(file, '', '.mp3');
      await checkTarget(target, overwrite);

      const detected = language ? null : detectLanguage(source);
      const lang = language ?? (LANGUAGES.includes(detected) ? detected : 'en');
      const parts = parseScript(source, { voice, lang });
      if (!parts.length) throw new Error('There is no text to read');
      const { samples, rate, cues } = await speak(await getEngine(), { parts, lang, speed, steps: STEPS[quality], pause }, progress(extra));

      const saved = await saveSound(target, [samples], rate);
      const voices = [...new Set(parts.map((part) => part.voice))].join(', ');
      const lines = [`Wrote ${saved}: ${(samples.length / rate).toFixed(1)} s in ${lang}${language || !detected ? '' : ' (detected)'}, voice ${voices}`];
      if (subtitles) lines.push(`Wrote ${await write(besides(target, '', `.${subtitles}`), new TextEncoder().encode(SUBTITLES[subtitles](cues)), { overwrite })}`);
      return reply(lines.join('\n'));
    },
  );
}
