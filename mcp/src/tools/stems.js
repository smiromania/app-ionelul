import path from 'node:path';
import { z } from 'zod';
import { mixStems } from '../../../src/tools/stems/audio.js';
import { MODEL, RATE, STEMS } from '../../../src/tools/stems/model.js';
import { runSegment, separate } from '../../../src/tools/stems/separate.js';
import { exists, resolve } from '../io.js';
import { cachedModel, loadOrt, progress } from '../models.js';
import { AUDIO_OUT, checkTarget, run, saveSound } from '../sound.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
/** All four stems are held in memory at once. */
const MAX_SECONDS = 15 * 60;
const PARTS = ['instrumental', ...STEMS];

let engine = null;
function getEngine() {
  engine ??= (async () => {
    const [ort, file] = await Promise.all([loadOrt(), cachedModel(MODEL, 'stems')]);
    return { ort, model: await ort.InferenceSession.create(file, { graphOptimizationLevel: 'basic' }) };
  })();
  engine.catch(() => (engine = null));
  return engine;
}

/** Any audio, or a video's sound, as 44.1 kHz stereo. */
async function decode(file, start, end) {
  const from = start ? ['-ss', String(start)] : [];
  const raw = await run([...from, '-i', file, '-t', String(end === undefined ? MAX_SECONDS + 1 : end - start), '-vn', '-ac', '2', '-ar', String(RATE), '-f', 'f32le', 'pipe:1']);
  const frames = Math.floor(raw.length / 8);
  if (!frames) throw new Error(`ffmpeg found no sound to read in ${file}`);
  if (frames > MAX_SECONDS * RATE) throw new Error(`At most ${MAX_SECONDS / 60} minutes can be separated in one go: pick a part with start and end`);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = raw.readFloatLE(i * 8);
    right[i] = raw.readFloatLE(i * 8 + 4);
  }
  return { left, right };
}

export function register(server) {
  const gain = z.number().min(0).max(2).optional();
  server.registerTool(
    'audio_separate',
    {
      title: 'Separate vocals and instruments',
      description:
        'Splits a song (any audio, or a video’s sound) into vocals, drums, bass and other instruments with the HTDemucs AI model, on this machine: ' +
        'karaoke tracks, a cappella, practice tracks without one instrument. By default writes the instrumental and the vocals; `mix` writes one track with the parts at your own volumes. ' +
        `Needs ffmpeg. Slow on long songs. The first call installs ONNX Runtime (about 113 MB) and downloads the model (${Math.round(MODEL.bytes / 1e6)} MB) into the cache.`,
      inputSchema: {
        file: z.string(),
        parts: z.array(z.enum(PARTS)).optional().describe('Files to write (default ["instrumental", "vocals"], or none with mix); instrumental is everything but the vocals'),
        mix: z.object({ vocals: gain, drums: gain, bass: gain, other: gain }).optional().describe('Volumes for one more file, 0 mutes and 1 keeps (parts left out stay at 1), e.g. { "vocals": 0.2 }'),
        start: z.number().min(0).optional().describe('Seconds; default the beginning'),
        end: z.number().positive().optional().describe('Seconds; default the end'),
        format: z.enum(Object.keys(AUDIO_OUT)).optional().describe('Default mp3'),
        outputDir: z.string().optional().describe('Default: next to the input'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, parts, mix, start = 0, end, format = 'mp3', outputDir, overwrite }, extra) => {
      const input = resolve(file);
      if (!(await exists(input))) throw new Error(`${input} does not exist`);
      if (end !== undefined && end <= start) throw new Error('end must be after start');
      const wanted = [...new Set(parts ?? (mix ? [] : ['instrumental', 'vocals'])), ...(mix ? ['mix'] : [])];
      if (!wanted.length) throw new Error('Pick at least one part, or pass mix');
      const dir = outputDir ? resolve(outputDir) : path.dirname(input);
      const targets = wanted.map((part) => [part, path.join(dir, `${path.parse(input).name}-${part}.${format}`)]);
      for (const [, target] of targets) await checkTarget(target, overwrite);

      const { left, right } = await decode(input, start, end);
      const ready = await getEngine();
      const stems = await separate(left, right, (l, r) => runSegment(ready, l, r), progress(extra));
      const gains = {
        ...Object.fromEntries(STEMS.map((stem) => [stem, STEMS.map((other) => Number(other === stem))])),
        instrumental: STEMS.map((stem) => Number(stem !== 'vocals')),
        mix: STEMS.map((stem) => mix?.[stem] ?? 1),
      };
      const lines = [`${path.basename(input)}: ${(left.length / RATE).toFixed(1)} s separated`];
      for (const [part, target] of targets) {
        const sound = mixStems(stems, gains[part]);
        lines.push(`Wrote ${await saveSound(target, [sound.left, sound.right], RATE)}`);
      }
      return reply(lines.join('\n'));
    },
  );
}
