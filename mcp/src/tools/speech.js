import { spawn } from 'node:child_process';
import { z } from 'zod';
import { EMBEDDING, SEGMENTATION, SPEAKERS_MB, diarize } from '../../../src/tools/speakers/diarize.js';
import { MAX_SPEAKERS, assignSpeakers } from '../../../src/tools/speakers/speakers.js';
import { detectSpokenLanguage } from '../../../src/tools/speech/detect.js';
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

let speakerModels;
/** Both speaker models with their processors, kept for the next call. */
function loadSpeakerModels() {
  speakerModels ??= transformers().then(async ({ AutoModel, AutoModelForAudioFrameClassification, AutoProcessor }) => {
    const options = { device: 'cpu', dtype: 'q8' };
    const [segmenter, segmenterProcessor, embedder, embedderProcessor] = await Promise.all([
      AutoModelForAudioFrameClassification.from_pretrained(SEGMENTATION, options),
      AutoProcessor.from_pretrained(SEGMENTATION),
      AutoModel.from_pretrained(EMBEDDING, options),
      AutoProcessor.from_pretrained(EMBEDDING),
    ]);
    return { segmenter, segmenterProcessor, embedder, embedderProcessor };
  });
  speakerModels.catch(() => (speakerModels = null));
  return speakerModels;
}

const name = (chunk) => `Speaker ${chunk.speaker + 1}: `;

/** Plain text as a dialogue: a paragraph each time someone else speaks. */
function toDialogue(chunks) {
  const turns = [];
  for (const chunk of chunks) {
    const last = turns[turns.length - 1];
    if (last?.speaker === chunk.speaker) last.text += ` ${chunk.text}`;
    else turns.push({ ...chunk });
  }
  return turns.map((turn) => name(turn) + turn.text).join('\n\n');
}

export function register(server) {
  server.registerTool(
    'speech_to_text',
    {
      title: 'Transcribe speech',
      description:
        'Transcribes speech from any audio or video file ffmpeg can read with OpenAI Whisper, on this machine: plain text, SRT or WebVTT subtitles, or text with timestamps. ' +
        `About 100 languages, detected automatically; can also translate the speech into English, and tell up to ${MAX_SPEAKERS} speakers apart. ` +
        `Models: ${Object.entries(SPEECH_MODELS)
          .map(([key, { mb }]) => `${key} (${mb} MB)`)
          .join(', ')}; bigger is slower and more accurate. ` +
        'Needs ffmpeg. The first call installs Transformers.js with ONNX Runtime (about 450 MB) and downloads the model into the cache.',
      inputSchema: {
        file: z.string(),
        model: z.enum(Object.keys(SPEECH_MODELS)).optional().describe('Default base'),
        language: z.string().optional().describe('ISO 639-1 code such as "ro" (default: detected)'),
        task: z.enum(['transcribe', 'translate']).optional().describe('translate gives English text (default transcribe)'),
        speakers: z.boolean().optional().describe(`Tell the speakers apart and start their lines with "Speaker 1: " and so on (default false; downloads ${SPEAKERS_MB} MB more, once)`),
        speaker_count: z.number().int().min(2).max(MAX_SPEAKERS).optional().describe('How many people speak, if known: more exact than finding out; turns speakers on'),
        format: z.enum(Object.keys(FORMATS)).optional().describe('Default txt'),
        output: z.string().optional().describe('Default: <name>.<format> next to the input (.txt for timestamped)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, model = 'base', language, task = 'transcribe', speaker_count, speakers = Boolean(speaker_count), format = 'txt', output, overwrite }) => {
      const samples = await decodeAudio(resolve(file));
      const duration = samples.length / RATE;
      const transcriber = await pipeline('automatic-speech-recognition', SPEECH_MODELS[model].id, {
        dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
      });
      const spoken = language?.toLowerCase() || (await detectSpokenLanguage(transcriber, samples, (await transformers()).Tensor, RATE));
      // 30-second windows with 5 seconds of overlap, as in the app.
      const result = await transcriber(samples, { language: spoken, task, return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
      let chunks = normalizeChunks(result.chunks ?? [{ text: result.text, timestamp: [0, duration] }], duration);
      if (!chunks.length) return reply(`No speech found in ${file} (${duration.toFixed(1)} s)`);
      let found = 0;
      if (speakers) {
        const turns = await diarize(samples, await loadSpeakerModels(), { count: speaker_count, cuts: chunks.map((chunk) => chunk.start) });
        found = new Set(turns.map((turn) => turn.speaker)).size;
        if (found > 1) chunks = assignSpeakers(chunks, turns);
      }
      const named = found > 1 ? chunks.map((chunk) => ({ ...chunk, text: name(chunk) + chunk.text })) : chunks;
      const text = found > 1 && format === 'txt' ? toDialogue(chunks) : FORMATS[format](named);
      const target = await write(output ?? besides(file, '', format === 'timestamped' ? '.txt' : `.${format}`), new TextEncoder().encode(text), { overwrite });
      const head = `Wrote ${target}: ${duration.toFixed(1)} s of audio in ${language ? spoken : `${spoken} (detected)`}, ${chunks.length} segments${task === 'translate' ? ', translated into English' : ''}${speakers ? `, ${found > 1 ? `${found} speakers` : 'only one speaker found'}` : ''}`;
      return reply(text.length > MAX_REPLY ? `${head}\n\n${text.slice(0, MAX_REPLY)}\n[… the rest is in the file]` : `${head}\n\n${text}`);
    },
  );
}
