/**
 * Background-noise removal with RNNoise (Xiph.Org, BSD; WebAssembly build by
 * Shiguredo, Apache-2.0), the same model as the web app's voice recorder.
 * ffmpeg decodes the sound to 48 kHz mono, RNNoise cleans it 10 ms at a
 * time, and ffmpeg encodes the result (or puts it back into the video).
 */
import { spawn } from 'node:child_process';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { besides, exists, resolve } from '../io.js';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const MISSING =
  'ffmpeg was not found. Install it (macOS: brew install ffmpeg, Debian/Ubuntu: sudo apt install ffmpeg, Windows: winget install ffmpeg) or set FFMPEG_PATH to its binary.';
const RATE = 48000;
const reply = (text) => ({ content: [{ type: 'text', text }] });

let rnnoise = null;
/** The RNNoise WebAssembly module, which only starts where it believes it is in a browser worker. */
function loadRnnoise() {
  rnnoise ??= (async () => {
    globalThis.WorkerGlobalScope ??= function WorkerGlobalScope() {};
    const { Rnnoise } = await import('@shiguredo/rnnoise-wasm');
    return Rnnoise.load();
  })();
  return rnnoise;
}

function run(args, { input } = {}) {
  return new Promise((done, fail) => {
    const child = spawn(FFMPEG, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    const out = [];
    let log = '';
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => (log = (log + chunk).slice(-4000)));
    child.on('error', (error) => fail(error.code === 'ENOENT' ? new Error(MISSING) : error));
    child.on('close', (code) => (code === 0 ? done(Buffer.concat(out)) : fail(new Error(`ffmpeg failed: ${log.trim().split('\n').slice(-3).join('\n')}`))));
    if (input) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

/** `samples` (48 kHz mono) with the noise turned down; `amount` 0-1 blends with the original. */
async function clean(samples, amount) {
  const model = await loadRnnoise();
  const state = model.createDenoiseState();
  const size = model.frameSize;
  const frame = new Float32Array(size);
  const out = new Float32Array(samples.length);
  try {
    for (let start = 0; start < samples.length; start += size) {
      const end = Math.min(samples.length, start + size);
      frame.fill(0);
      for (let i = start; i < end; i++) frame[i - start] = samples[i] * 32768;
      state.processFrame(frame);
      for (let i = start; i < end; i++) out[i] = (frame[i - start] / 32768) * amount + samples[i] * (1 - amount);
    }
  } finally {
    state.destroy();
  }
  return out;
}

const AUDIO_OUT = {
  wav: ['-c:a', 'pcm_s16le'],
  mp3: ['-c:a', 'libmp3lame', '-q:a', '3'],
  m4a: ['-c:a', 'aac', '-b:a', '160k'],
  flac: ['-c:a', 'flac'],
  ogg: ['-c:a', 'libopus', '-b:a', '96k'],
  opus: ['-c:a', 'libopus', '-b:a', '96k'],
};
const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm|avi)$/i;

export function register(server) {
  server.registerTool(
    'audio_denoise',
    {
      title: 'Remove background noise',
      description:
        'Turns down background noise (fans, traffic, hum, keyboard) in a recording and keeps the voice, with RNNoise on this machine. ' +
        'Takes any audio or video ffmpeg reads; writes WAV, MP3, M4A, FLAC or OGG by the output extension (default <name>-clean.wav), ' +
        'or, for a video, the same video with the cleaned sound when the output is a video file. The sound comes out mono. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('Default: <name>-clean.wav next to the input; a .mp4/.mov/.mkv/.webm output keeps the video'),
        amount: z.number().min(0).max(1).optional().describe('1 removes as much as it can (default); lower blends some of the original back'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, output, amount = 1, overwrite }) => {
      const input = resolve(file);
      if (!(await exists(input))) throw new Error(`${input} does not exist`);
      const target = output ? resolve(output) : besides(input, '-clean', '.wav');
      if (target === input) throw new Error('The output must be a different file than the input');
      if (!overwrite && (await exists(target))) throw new Error(`${target} already exists (pass overwrite: true to replace it)`);
      const ext = path.extname(target).slice(1).toLowerCase();
      const video = VIDEO_EXT.test(target);
      if (!video && !AUDIO_OUT[ext]) throw new Error(`Pick an output ending in ${Object.keys(AUDIO_OUT).join(', ')}, or a video extension`);

      const raw = await run(['-i', input, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1']);
      if (!raw.length) throw new Error(`${file} has no sound`);
      const samples = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 4));
      const cleaned = await clean(samples, amount);

      await mkdir(path.dirname(target), { recursive: true });
      const part = `${target}.part`;
      const pcm = Buffer.from(cleaned.buffer, cleaned.byteOffset, cleaned.byteLength);
      const sound = ['-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0'];
      try {
        if (video) {
          const codec = ext === 'webm' ? ['-c:a', 'libopus', '-b:a', '128k'] : ['-c:a', 'aac', '-b:a', '160k'];
          await run(['-i', input, ...sound, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...codec, '-shortest', '-f', ext === 'mkv' ? 'matroska' : ext === 'm4v' ? 'mp4' : ext, '-y', part], { input: pcm });
        } else {
          await run([...sound, ...AUDIO_OUT[ext], '-f', { m4a: 'ipod', opus: 'ogg' }[ext] ?? ext, '-y', part], { input: pcm });
        }
        await rename(part, target);
      } finally {
        await rm(part, { force: true });
      }
      const seconds = (samples.length / RATE).toFixed(1);
      return reply(`Wrote ${target}: ${seconds} s with the background noise removed, ${Math.max(1, Math.round((await stat(target)).size / 1024))} kB`);
    },
  );
}
