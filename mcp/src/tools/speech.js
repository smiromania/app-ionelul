import { spawn } from 'node:child_process';
import { z } from 'zod';
import { SPEECH_MODELS } from '../../../src/tools/speech/models.js';
import { normalizeChunks, toSrt, toText, toTimestamped, toVtt } from '../../../src/tools/speech/subtitles.js';
import { besides, resolve, write } from '../io.js';
import { pipeline, transformers } from '../transformers.js';
import { FFMPEG, MISSING } from './video.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const RATE = 16000;
const FORMATS = { txt: toText, srt: toSrt, vtt: toVtt, timestamped: toTimestamped };
/** Longer transcripts are left in the file only. */
const MAX_REPLY = 20000;

/** Any audio, or a video's sound, as 16 kHz mono samples (what Whisper takes). */
function decodeAudio(file) {
  return new Promise((done, fail) => {
    const child = spawn(FFMPEG, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const chunks = [];
    let log = '';
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => (log = (log + chunk).slice(-4000)));
    child.on('error', (error) => fail(error.code === 'ENOENT' ? new Error(MISSING) : error));
    child.on('close', (code) => {
      const bytes = Buffer.concat(chunks);
      if (code !== 0 || !bytes.length) return fail(new Error(`ffmpeg found no sound to read in ${file}${log.trim() ? `:\n${log.trim().split('\n').slice(-3).join('\n')}` : ''}`));
      // A copy, so the samples start on a 4-byte boundary.
      done(new Float32Array(new Uint8Array(bytes).buffer));
    });
  });
}

/**
 * Whisper's own guess from the first 30 seconds: the likeliest language token
 * after <|startoftranscript|>. Transformers.js skips this and assumes English.
 */
async function detectLanguage(transcriber, samples) {
  const { Tensor } = await transformers();
  const config = transcriber.model.generation_config;
  const { input_features } = await transcriber.processor(samples.subarray(0, 30 * RATE));
  const { logits } = await transcriber.model({ input_features, decoder_input_ids: new Tensor('int64', [BigInt(config.decoder_start_token_id)], [1, 1]) });
  let best = null;
  for (const [token, id] of Object.entries(config.lang_to_id)) if (!best || logits.data[id] > logits.data[best.id]) best = { token, id };
  return best.token.slice(2, -2);
}

export function register(server) {
  server.registerTool(
    'speech_to_text',
    {
      title: 'Transcribe speech',
      description:
        'Transcribes speech from any audio or video file ffmpeg can read with OpenAI Whisper, on this machine: plain text, SRT or WebVTT subtitles, or text with timestamps. ' +
        'About 100 languages, detected automatically; can also translate the speech into English. ' +
        `Models: ${Object.entries(SPEECH_MODELS)
          .map(([key, { mb }]) => `${key} (${mb} MB)`)
          .join(', ')}; bigger is slower and more accurate. ` +
        'Needs ffmpeg. The first call installs Transformers.js with ONNX Runtime (about 450 MB) and downloads the model into the cache.',
      inputSchema: {
        file: z.string(),
        model: z.enum(Object.keys(SPEECH_MODELS)).optional().describe('Default base'),
        language: z.string().optional().describe('ISO 639-1 code such as "ro" (default: detected)'),
        task: z.enum(['transcribe', 'translate']).optional().describe('translate gives English text (default transcribe)'),
        format: z.enum(Object.keys(FORMATS)).optional().describe('Default txt'),
        output: z.string().optional().describe('Default: <name>.<format> next to the input (.txt for timestamped)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, model = 'base', language, task = 'transcribe', format = 'txt', output, overwrite }) => {
      const samples = await decodeAudio(resolve(file));
      const duration = samples.length / RATE;
      const transcriber = await pipeline('automatic-speech-recognition', SPEECH_MODELS[model].id, {
        dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
      });
      const spoken = language?.toLowerCase() || (await detectLanguage(transcriber, samples));
      // 30-second windows with 5 seconds of overlap, as in the app.
      const result = await transcriber(samples, { language: spoken, task, return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
      const chunks = normalizeChunks(result.chunks ?? [{ text: result.text, timestamp: [0, duration] }], duration);
      if (!chunks.length) return reply(`No speech found in ${file} (${duration.toFixed(1)} s)`);
      const text = FORMATS[format](chunks);
      const target = await write(output ?? besides(file, '', format === 'timestamped' ? '.txt' : `.${format}`), new TextEncoder().encode(text), { overwrite });
      const head = `Wrote ${target}: ${duration.toFixed(1)} s of audio in ${language ? spoken : `${spoken} (detected)`}, ${chunks.length} segments${task === 'translate' ? ', translated into English' : ''}`;
      return reply(text.length > MAX_REPLY ? `${head}\n\n${text.slice(0, MAX_REPLY)}\n[… the rest is in the file]` : `${head}\n\n${text}`);
    },
  );
}
