/** Sound in and out through ffmpeg: decoding to samples, encoding by the output's extension. */
import { spawn } from 'node:child_process';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { exists } from './io.js';
import { FFMPEG, MISSING } from './tools/video.js';

export function run(args, { input } = {}) {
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

export const AUDIO_OUT = {
  wav: ['-c:a', 'pcm_s16le'],
  mp3: ['-c:a', 'libmp3lame', '-q:a', '3'],
  m4a: ['-c:a', 'aac', '-b:a', '160k'],
  flac: ['-c:a', 'flac'],
  ogg: ['-c:a', 'libopus', '-b:a', '96k'],
  opus: ['-c:a', 'libopus', '-b:a', '96k'],
};

export const formatOf = (file) => path.extname(file).slice(1).toLowerCase();
/** ffmpeg's name for the container of an audio extension. */
export const container = (ext) => ({ m4a: 'ipod', opus: 'ogg' })[ext] ?? ext;

/** Fails before any work is done when a sound file can't be written to `target`. */
export async function checkTarget(target, overwrite) {
  if (!AUDIO_OUT[formatOf(target)]) throw new Error(`Pick an output ending in ${Object.keys(AUDIO_OUT).join(', ')}`);
  if (!overwrite && (await exists(target))) throw new Error(`${target} already exists (pass overwrite: true to replace it)`);
}

/** `channels` (one or two Float32Array) as a sound file; resolves to "<path>, <size> kB". */
export async function saveSound(target, channels, rate) {
  const pcm = new Float32Array(channels[0].length * channels.length);
  channels.forEach((channel, c) => {
    for (let i = 0; i < channel.length; i++) pcm[i * channels.length + c] = channel[i];
  });
  const ext = formatOf(target);
  const part = `${target}.part`;
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await run(['-f', 'f32le', '-ar', String(rate), '-ac', String(channels.length), '-i', 'pipe:0', ...AUDIO_OUT[ext], '-f', container(ext), '-y', part], { input: Buffer.from(pcm.buffer) });
    await rename(part, target);
  } finally {
    await rm(part, { force: true });
  }
  return `${target}, ${Math.max(1, Math.round((await stat(target)).size / 1024))} kB`;
}
