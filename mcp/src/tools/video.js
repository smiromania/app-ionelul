import { spawn } from 'node:child_process';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { besides, exists, resolve } from '../io.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });

// Node has no WebCodecs, so video goes through the ffmpeg already on the machine.
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const MISSING =
  'ffmpeg was not found. Install it (macOS: brew install ffmpeg, Debian/Ubuntu: sudo apt install ffmpeg, Windows: winget install ffmpeg) or set FFMPEG_PATH to its binary.';

function ffmpeg(args) {
  return new Promise((done, fail) => {
    const child = spawn(FFMPEG, ['-hide_banner', '-nostdin', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    child.stderr.on('data', (chunk) => (log = (log + chunk).slice(-20000)));
    child.on('error', (error) => fail(error.code === 'ENOENT' ? new Error(MISSING) : error));
    child.on('close', (code) => done({ code, log }));
  });
}

/** Duration, size and streams, read from ffmpeg's description of the file. */
async function probe(file) {
  const { log } = await ffmpeg(['-i', file]);
  if (/No such file|Invalid data found/.test(log)) throw new Error(`${file} is not a video or audio file ffmpeg can read`);
  const time = log.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const size = log.match(/Stream #.*Video:.*?, (\d{2,5})x(\d{2,5})/);
  const rate = log.match(/Stream #.*Video:.*?, (\d+(?:\.\d+)?) fps/);
  return {
    duration: time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : null,
    width: size ? Number(size[1]) : 0,
    height: size ? Number(size[2]) : 0,
    fps: rate ? Number(rate[1]) : null,
    hasVideo: /Stream #.*Video:/.test(log),
    hasAudio: /Stream #.*Audio:/.test(log),
  };
}

/** Runs ffmpeg into a temporary file next to `target`, renamed only when the encode succeeds. */
async function encode(input, target, { muxer, before = [], after, overwrite }) {
  if (target === input) throw new Error('The output must be a different file than the input');
  if (!overwrite && (await exists(target))) throw new Error(`${target} already exists (pass overwrite: true to replace it)`);
  await mkdir(path.dirname(target), { recursive: true });
  const part = `${target}.part`;
  const { code, log } = await ffmpeg([...before, '-i', input, ...after, '-f', muxer, '-y', part]);
  if (code !== 0) {
    await rm(part, { force: true });
    const reason = log.trim().split('\n').filter((line) => !/^\s/.test(line)).slice(-3).join('\n');
    throw new Error(`ffmpeg could not convert ${input}:\n${reason}`);
  }
  await rename(part, target);
  return (await stat(target)).size;
}

/** Seek and length arguments for a clip of the input. */
function clip(start, end, duration) {
  if (end != null && end <= (start ?? 0)) throw new Error('end must be after start');
  if (start != null && duration != null && start >= duration) throw new Error(`start is past the end of the video (${duration.toFixed(1)} s)`);
  return {
    before: start ? ['-ss', String(start)] : [],
    after: end != null ? ['-t', String(end - (start ?? 0))] : [],
    length: Math.max(0, Math.min(end ?? Infinity, duration ?? Infinity) - (start ?? 0)),
  };
}

const kb = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} kB`;
const seconds = (value) => (Number.isFinite(value) ? `${value.toFixed(1)} s` : 'unknown length');

/** Container, codecs and quality settings per output format. */
const FORMATS = {
  mp4: { muxer: 'mp4', video: 'h264' },
  mov: { muxer: 'mov', video: 'h264' },
  mkv: { muxer: 'matroska', video: 'h264' },
  webm: { muxer: 'webm', video: 'vp9' },
  mp3: { muxer: 'mp3', audio: ['-c:a', 'libmp3lame'], q: { high: ['-q:a', '2'], medium: ['-q:a', '4'], low: ['-q:a', '6'] } },
  m4a: { muxer: 'ipod', audio: ['-c:a', 'aac'], q: { high: ['-b:a', '192k'], medium: ['-b:a', '128k'], low: ['-b:a', '96k'] } },
  ogg: { muxer: 'ogg', audio: ['-c:a', 'libopus'], q: { high: ['-b:a', '160k'], medium: ['-b:a', '112k'], low: ['-b:a', '64k'] } },
  wav: { muxer: 'wav', audio: ['-c:a', 'pcm_s16le'], q: {} },
};
const CRF = { h264: { high: 20, medium: 24, low: 30 }, vp9: { high: 30, medium: 36, low: 42 } };
const VIDEO_CODEC = {
  h264: (crf) => ['-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf), '-pix_fmt', 'yuv420p'],
  vp9: (crf) => ['-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4'],
};
const AUDIO_CODEC = {
  h264: { high: ['-c:a', 'aac', '-b:a', '192k'], medium: ['-c:a', 'aac', '-b:a', '128k'], low: ['-c:a', 'aac', '-b:a', '96k'] },
  vp9: { high: ['-c:a', 'libopus', '-b:a', '160k'], medium: ['-c:a', 'libopus', '-b:a', '112k'], low: ['-c:a', 'libopus', '-b:a', '64k'] },
};

const time = z.number().min(0);
const GIF_SECONDS = 60;

export function register(server) {
  server.registerTool(
    'video_convert',
    {
      title: 'Convert and compress video',
      description:
        'Converts video between MP4, MOV, MKV (H.264 + AAC) and WebM (VP9 + Opus), or extracts the sound to MP3, M4A, OGG or WAV, with ffmpeg on this machine. ' +
        'Can shrink to a maximum height (aspect kept, never enlarged), cap the frame rate, trim to a start/end and drop the sound. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        format: z.enum(Object.keys(FORMATS)).optional().describe('Default: from the output extension, else mp4'),
        output: z.string().optional().describe('Default: <name>.<format> next to the input (<name>-converted.<format> for the same extension)'),
        quality: z.enum(['high', 'medium', 'low']).optional().describe('Lower means smaller files (default medium)'),
        maxHeight: z.number().int().min(16).max(4320).optional().describe('e.g. 1080, 720, 480'),
        fps: z.number().min(1).max(120).optional().describe('Frame rate cap'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe('Seconds'),
        mute: z.boolean().optional().describe('Drop the sound'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, format, output, quality = 'medium', maxHeight, fps, start, end, mute = false, overwrite }) => {
      const input = resolve(file);
      const kind = format ?? path.extname(output ?? '').slice(1).toLowerCase().replace('m4v', 'mp4');
      const spec = FORMATS[kind] ?? FORMATS.mp4;
      const ext = `.${FORMATS[kind] ? kind : 'mp4'}`;
      const target = output ? resolve(output) : besides(input, path.extname(input).toLowerCase() === ext ? '-converted' : '', ext);
      const info = await probe(input);
      const cut = clip(start, end, info.duration);
      const args = [...cut.after, '-map_metadata', '-1'];

      if (spec.video) {
        if (!info.hasVideo) throw new Error(`${file} has no video track; pick mp3, m4a, ogg or wav to convert its sound`);
        const filters = [];
        if (maxHeight && info.height > maxHeight) filters.push(`scale=-2:${maxHeight}:flags=lanczos`);
        if (fps && !(info.fps <= fps)) filters.push(`fps=${fps}`);
        args.push('-map', '0:v:0', ...VIDEO_CODEC[spec.video](CRF[spec.video][quality]));
        if (filters.length) args.push('-vf', filters.join(','));
        if (!mute && info.hasAudio) args.push('-map', '0:a:0', ...AUDIO_CODEC[spec.video][quality]);
        if (spec.muxer === 'mp4' || spec.muxer === 'mov') args.push('-movflags', '+faststart');
      } else {
        if (!info.hasAudio) throw new Error(`${file} has no sound to extract`);
        args.push('-vn', '-map', '0:a:0', ...spec.audio, ...(spec.q[quality] ?? []));
      }

      const size = await encode(input, target, { muxer: spec.muxer, before: cut.before, after: args, overwrite });
      const out = await probe(target);
      const shape = out.hasVideo ? `${out.width}x${out.height}, ` : '';
      const sound = out.hasVideo && !out.hasAudio ? ', no sound' : '';
      return reply(`Wrote ${target}: ${shape}${seconds(out.duration)}${sound}, ${kb((await stat(input)).size)} -> ${kb(size)}`);
    },
  );

  server.registerTool(
    'video_to_gif',
    {
      title: 'GIF from a video',
      description:
        `Turns a clip of a video (at most ${GIF_SECONDS} s) into an animated GIF with ffmpeg on this machine, using a palette made for that clip. ` +
        'Pick the part with start/end; frame rate and width keep the file small. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('.gif path (default: <name>.gif next to the video)'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe(`Seconds (default: the end of the video, at most ${GIF_SECONDS} s after start)`),
        fps: z.number().int().min(1).max(30).optional().describe('Default 10'),
        width: z.number().int().min(16).max(1920).optional().describe('Default 480 (never enlarged)'),
        loop: z.boolean().optional().describe('Default true'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, output, start, end, fps = 10, width = 480, loop = true, overwrite }) => {
      const input = resolve(file);
      const target = output ? resolve(output) : besides(input, '', '.gif');
      const info = await probe(input);
      if (!info.hasVideo) throw new Error(`${file} has no video track`);
      const cut = clip(start, end, info.duration);
      if (cut.length > GIF_SECONDS) throw new Error(`The clip is ${seconds(cut.length)}; pick at most ${GIF_SECONDS} s with start and end`);
      const scale = `scale='min(${width},iw)':-1:flags=lanczos`;
      const graph = `fps=${fps},${scale},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
      const size = await encode(input, target, {
        muxer: 'gif',
        before: cut.before,
        after: [...cut.after, '-filter_complex', graph, '-an', '-loop', loop ? '0' : '-1'],
        overwrite,
      });
      const out = await probe(target);
      return reply(`Wrote ${target}: ${out.width}x${out.height}, ${seconds(cut.length)} at ${fps} fps, ${kb(size)}`);
    },
  );
}
