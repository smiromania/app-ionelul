import { spawn } from 'node:child_process';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { besides, exists, resolve } from '../io.js';
import { SCALE, upscaler } from '../upscale.js';
import { stamp } from '../../../src/tools/media/frames.js';
import { detectKeyColor } from '../../../src/tools/video-background/key.js';
import { detectStatic, maskRegions } from '../../../src/tools/video-watermark/fill.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });

// Node has no WebCodecs, so video goes through the ffmpeg already on the machine.
export const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
export const MISSING =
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
  const codecs = { video: log.match(/Stream #.*Video: (\w+)/)?.[1] ?? null, audio: log.match(/Stream #.*Audio: (\w+)/)?.[1] ?? null };
  return {
    // ffmpeg turns frames upright when it decodes them; a quarter turn swaps the decoded size.
    turned: /rotation of -?(90|270)/.test(log),
    duration: time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : null,
    width: size ? Number(size[1]) : 0,
    height: size ? Number(size[2]) : 0,
    fps: rate ? Number(rate[1]) : null,
    hasVideo: Boolean(codecs.video),
    hasAudio: Boolean(codecs.audio),
    videoCodec: codecs.video,
    audioCodec: codecs.audio,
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

/** Containers with the codecs they take (the first is the default), and the audio-only formats. */
const FORMATS = {
  mp4: { muxer: 'mp4', video: ['h264', 'h265', 'av1', 'vp9'], audio: ['aac', 'opus', 'mp3', 'flac'] },
  mov: { muxer: 'mov', video: ['h264', 'h265'], audio: ['aac', 'mp3', 'pcm'] },
  mkv: { muxer: 'matroska', video: ['h264', 'h265', 'av1', 'vp9', 'vp8'], audio: ['aac', 'opus', 'mp3', 'flac', 'vorbis', 'pcm'] },
  webm: { muxer: 'webm', video: ['vp9', 'av1', 'vp8'], audio: ['opus', 'vorbis'] },
  ts: { muxer: 'mpegts', video: ['h264', 'h265'], audio: ['aac', 'mp3'] },
  avi: { muxer: 'avi', video: ['h264'], audio: ['mp3', 'pcm'] },
  mp3: { muxer: 'mp3', audio: ['mp3'] },
  m4a: { muxer: 'ipod', audio: ['aac'] },
  ogg: { muxer: 'ogg', audio: ['opus', 'vorbis'] },
  wav: { muxer: 'wav', audio: ['pcm'] },
};
const pick = (q, high, medium, low) => String({ high, medium, low }[q]);
const VIDEO_CODEC = {
  h264: (q) => ['-c:v', 'libx264', '-preset', 'fast', '-crf', pick(q, 20, 24, 30), '-pix_fmt', 'yuv420p'],
  h265: (q) => ['-c:v', 'libx265', '-preset', 'fast', '-crf', pick(q, 22, 28, 32), '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error'],
  av1: (q) => ['-c:v', 'libsvtav1', '-preset', '8', '-crf', pick(q, 28, 35, 45), '-pix_fmt', 'yuv420p'],
  vp9: (q) => ['-c:v', 'libvpx-vp9', '-crf', pick(q, 30, 36, 42), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4'],
  vp8: (q) => ['-c:v', 'libvpx', '-crf', pick(q, 8, 16, 30), '-b:v', '8M', '-deadline', 'good', '-cpu-used', '4'],
};
const AUDIO_CODEC = {
  aac: (q) => ['-c:a', 'aac', '-b:a', pick(q, '192k', '128k', '96k')],
  opus: (q) => ['-c:a', 'libopus', '-b:a', pick(q, '160k', '112k', '64k')],
  mp3: (q) => ['-c:a', 'libmp3lame', '-q:a', pick(q, 2, 4, 6)],
  vorbis: (q) => ['-c:a', 'libvorbis', '-q:a', pick(q, 6, 4, 2)],
  flac: () => ['-c:a', 'flac'],
  pcm: () => ['-c:a', 'pcm_s16le'],
};
const VIDEO_CODECS = Object.keys(VIDEO_CODEC);
const AUDIO_CODECS = Object.keys(AUDIO_CODEC);
const list = (items) => items.join(', ');

const time = z.number().min(0);
const GIF_SECONDS = 60;
/** Frames written by one video_frames call. */
const MAX_FRAMES = 500;
const UPSCALE_SECONDS = 60;
/** Sample frames compared to find a static watermark, and the width they are compared at. */
const WATERMARK_SAMPLES = 12;
const WATERMARK_WIDTH = 320;
/** H.264 encoders and players top out around 4K. */
const MAX_UPSCALED = [3840, 2160];
/** Audio codecs MP4 takes as they are; anything else becomes AAC. */
const MP4_AUDIO = ['aac', 'mp3', 'opus', 'ac3', 'eac3', 'alac', 'flac'];

/** Reads exactly `size` bytes at a time from a stream. */
async function* frames(stream, size) {
  let pending = Buffer.alloc(0);
  for await (const chunk of stream) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= size) {
      yield pending.subarray(0, size);
      pending = pending.subarray(size);
    }
  }
}

/** Writes to a child's stdin, waiting when its buffer is full. */
const feed = (stdin, bytes) => (stdin.write(bytes) ? Promise.resolve() : new Promise((done) => stdin.once('drain', done)));

function pipeFfmpeg(args, stdin) {
  const child = spawn(FFMPEG, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], { stdio: [stdin, 'pipe', 'pipe'] });
  let log = '';
  child.stderr.on('data', (chunk) => (log = (log + chunk).slice(-4000)));
  const closed = new Promise((done, fail) => {
    child.on('error', (error) => fail(error.code === 'ENOENT' ? new Error(MISSING) : error));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`ffmpeg failed: ${log.trim().split('\n').slice(-3).join('\n')}`))));
  });
  return { child, closed };
}

export function register(server) {
  server.registerTool(
    'video_convert',
    {
      title: 'Convert and compress video',
      description:
        'Converts any video ffmpeg on this machine can read (AVI, WMV, FLV, MPEG, H.266/VVC with ffmpeg 7+…) to MP4, MOV, MKV, WebM, MPEG-TS or AVI, ' +
        'or extracts the sound to MP3, M4A, OGG or WAV. Picks the video codec (H.264, H.265, AV1, VP9, VP8) and audio codec, or copies the streams with no re-encode (videoCodec/audioCodec "copy", e.g. MKV to MP4). ' +
        'Can shrink to a maximum height (aspect kept, never enlarged), cap the frame rate, trim to a start/end and drop the sound. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        format: z.enum(Object.keys(FORMATS)).optional().describe('Default: from the output extension, else mp4'),
        output: z.string().optional().describe('Default: <name>.<format> next to the input (<name>-converted.<format> for the same extension)'),
        videoCodec: z.enum([...VIDEO_CODECS, 'copy']).optional().describe('Default: h264, or vp9 for webm; "copy" keeps the original stream'),
        audioCodec: z.enum([...AUDIO_CODECS, 'copy']).optional().describe('Default: the format\'s first (aac, opus for webm/ogg, mp3, pcm); "copy" keeps it'),
        quality: z.enum(['high', 'medium', 'low']).optional().describe('Lower means smaller files (default medium)'),
        maxHeight: z.number().int().min(16).max(4320).optional().describe('e.g. 1080, 720, 480'),
        fps: z.number().min(1).max(120).optional().describe('Frame rate cap'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe('Seconds'),
        mute: z.boolean().optional().describe('Drop the sound'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, format, output, videoCodec, audioCodec, quality = 'medium', maxHeight, fps, start, end, mute = false, overwrite }) => {
      const input = resolve(file);
      const kind = format ?? path.extname(output ?? '').slice(1).toLowerCase().replace('m4v', 'mp4');
      const spec = FORMATS[kind] ?? FORMATS.mp4;
      const ext = `.${FORMATS[kind] ? kind : 'mp4'}`;
      const target = output ? resolve(output) : besides(input, path.extname(input).toLowerCase() === ext ? '-converted' : '', ext);
      const info = await probe(input);
      const cut = clip(start, end, info.duration);
      const args = [...cut.after, '-map_metadata', '-1'];

      const vcodec = videoCodec ?? spec.video?.[0];
      const acodec = audioCodec ?? spec.audio[0];
      const name = ext.slice(1);
      if (spec.video && vcodec !== 'copy' && !spec.video.includes(vcodec)) throw new Error(`${name} takes the video codecs ${list(spec.video)}, not ${vcodec}`);
      if (acodec !== 'copy' && !spec.audio.includes(acodec)) throw new Error(`${name} takes the audio codecs ${list(spec.audio)}, not ${acodec}`);
      const sound = mute || !info.hasAudio ? [] : ['-map', '0:a:0', ...(acodec === 'copy' ? ['-c:a', 'copy'] : AUDIO_CODEC[acodec](quality))];

      if (spec.video) {
        if (!info.hasVideo) throw new Error(`${file} has no video track; pick mp3, m4a, ogg or wav to convert its sound`);
        const filters = [];
        if (maxHeight && info.height > maxHeight) filters.push(`scale=-2:${maxHeight}:flags=lanczos`);
        if (fps && !(info.fps <= fps)) filters.push(`fps=${fps}`);
        if (vcodec === 'copy' && filters.length) throw new Error('maxHeight and fps need a re-encode: pick a videoCodec instead of copy');
        args.push('-map', '0:v:0', ...(vcodec === 'copy' ? ['-c:v', 'copy'] : VIDEO_CODEC[vcodec](quality)));
        if (filters.length) args.push('-vf', filters.join(','));
        // Apple players only take HEVC tagged hvc1.
        if ((spec.muxer === 'mp4' || spec.muxer === 'mov') && (vcodec === 'h265' || (vcodec === 'copy' && info.videoCodec === 'hevc'))) args.push('-tag:v', 'hvc1');
        args.push(...sound);
        if (spec.muxer === 'mp4' || spec.muxer === 'mov') args.push('-movflags', '+faststart');
      } else {
        if (!info.hasAudio) throw new Error(`${file} has no sound to extract`);
        args.push('-vn', ...sound);
      }

      const size = await encode(input, target, { muxer: spec.muxer, before: cut.before, after: args, overwrite });
      const out = await probe(target);
      const streams = [out.hasVideo && `${out.videoCodec} ${out.width}x${out.height}`, out.audioCodec ?? 'no sound'].filter(Boolean).join(', ');
      return reply(`Wrote ${target}: ${streams}, ${seconds(out.duration)}, ${kb((await stat(input)).size)} -> ${kb(size)}`);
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

  server.registerTool(
    'video_upscale',
    {
      title: 'AI video upscaling',
      description:
        `Enlarges a video (or a clip of it, at most ${UPSCALE_SECONDS} s) 2x or 4x with Real-ESRGAN, frame by frame, on this machine; results up to 4K. ` +
        'Reads anything ffmpeg reads, including OpenCV MPEG-4 (mp4v); writes H.264 MP4 with the sound kept. Every frame goes through the model, so expect ' +
        'about 0.5 s per 480p frame on a recent CPU. The first call installs ONNX Runtime (about 113 MB) and downloads the model (5 MB). Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        output: z.string().optional().describe('.mp4 path (default: <name>-<scale>x.mp4 next to the video)'),
        scale: z.union([z.literal(2), z.literal(4)]).optional().describe('Default 2'),
        model: z.enum(['general', 'anime']).optional().describe('general for live action (default), anime for animation (about twice as fast)'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe(`Seconds (default: the end, at most ${UPSCALE_SECONDS} s after start)`),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, output, scale = 2, model = 'general', start, end, overwrite }, extra) => {
      const input = resolve(file);
      const target = output ? resolve(output) : besides(input, `-${scale}x`, '.mp4');
      if (target === input) throw new Error('The output must be a different file than the input');
      if (!overwrite && (await exists(target))) throw new Error(`${target} already exists (pass overwrite: true to replace it)`);
      const info = await probe(input);
      if (!info.hasVideo || !info.width) throw new Error(`${file} has no video track`);
      const [width, height] = info.turned ? [info.height, info.width] : [info.width, info.height];
      const [OW, OH] = [width * scale, height * scale];
      const [maxLong, maxShort] = MAX_UPSCALED;
      if (Math.max(OW, OH) > maxLong || Math.min(OW, OH) > maxShort) throw new Error(`${width}x${height} at ${scale}x would pass 4K (${maxLong}x${maxShort}); shrink it first or pick 2x`);
      const cut = clip(start, end, info.duration);
      const length = Math.min(cut.length, UPSCALE_SECONDS);
      if (!(length > 0)) throw new Error('The clip is empty');
      const fps = info.fps || 25;
      const total = Math.max(1, Math.round(length * fps));
      const ai = await upscaler(model);

      await mkdir(path.dirname(target), { recursive: true });
      const part = `${target}.part`;
      const window = [...cut.before, '-i', input, '-t', String(length)];
      const reader = pipeFfmpeg([...window, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], 'ignore');
      const sound = info.hasAudio ? ['-map', '1:a:0', ...(MP4_AUDIO.includes(info.audioCodec) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'])] : [];
      const writer = pipeFfmpeg(
        [
          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width * SCALE}x${height * SCALE}`, '-framerate', String(fps), '-i', '-',
          ...window, '-map', '0:v:0', ...sound,
          ...(scale === SCALE ? [] : ['-vf', `scale=${OW}:${OH}:flags=lanczos`]),
          '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-shortest', '-f', 'mp4', '-y', part,
        ],
        'pipe',
      );
      writer.closed.catch(() => {});
      let done = 0;
      try {
        for await (const frame of frames(reader.child.stdout, width * height * 3)) {
          await feed(writer.child.stdin, await ai.run(width, height, frame));
          done++;
          if (extra?._meta?.progressToken !== undefined) {
            await extra.sendNotification({ method: 'notifications/progress', params: { progressToken: extra._meta.progressToken, progress: done, total } }).catch(() => {});
          }
        }
        await reader.closed;
        writer.child.stdin.end();
        await writer.closed;
      } catch (error) {
        reader.child.kill();
        writer.child.kill();
        await rm(part, { force: true });
        throw error;
      }
      await rename(part, target);
      const out = await probe(target);
      const trimmed = cut.length > UPSCALE_SECONDS ? ` (the first ${UPSCALE_SECONDS} s of the clip)` : '';
      return reply(`Wrote ${target}: ${out.width}x${out.height}, ${done} frames, ${seconds(out.duration)}${trimmed}, ${out.audioCodec ?? 'no sound'}, ${kb((await stat(target)).size)}`);
    },
  );
  server.registerTool(
    'video_frames',
    {
      title: 'Frames from a video',
      description:
        `Saves still images from a video with ffmpeg on this machine: one every N seconds, a set number spread over the clip, one at each scene change, or every frame (at most ${MAX_FRAMES}). ` +
        'Files are PNG, JPG or WebP named by their time (name-00m02s000.png), in a folder next to the video. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        mode: z.enum(['interval', 'count', 'scenes', 'all']).describe('interval: every `every` seconds; count: `count` frames spread evenly; scenes: the first frame of each shot; all: every frame'),
        every: z.number().min(0.04).max(3600).optional().describe('Seconds between frames for interval (default 1)'),
        count: z.number().int().min(1).max(MAX_FRAMES).optional().describe('Frames for count (default 12)'),
        sensitivity: z.number().min(1).max(100).optional().describe('Scene detection, higher finds smaller changes (default 50)'),
        format: z.enum(['png', 'jpg', 'webp']).optional().describe('Default png'),
        width: z.number().int().min(16).max(7680).optional().describe('Shrink to this width (never enlarged)'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe('Seconds'),
        folder: z.string().optional().describe('Default: <name>-frames next to the video'),
        overwrite: z.boolean().optional().describe('Replace frames with the same names'),
      },
    },
    async ({ file, mode, every = 1, count = 12, sensitivity = 50, format = 'png', width, start, end, folder, overwrite = false }) => {
      const input = resolve(file);
      const info = await probe(input);
      if (!info.hasVideo) throw new Error(`${file} has no video track`);
      const cut = clip(start, end, info.duration);
      const length = cut.length || info.duration || 0;
      const offset = start ?? 0;
      let select = null;
      if (mode === 'interval') select = `isnan(prev_selected_t)+gte(t-prev_selected_t\\,${every})`;
      else if (mode === 'count') {
        // The middle of `count` equal parts, so the first and last frames are not the black ones at the edges.
        const step = length / count;
        select = `gte(t\\,${(step / 2).toFixed(3)})*(isnan(prev_selected_t)+gte(t-prev_selected_t\\,${(step * 0.999).toFixed(3)}))`;
      } else if (mode === 'scenes') select = `eq(n\\,0)+gt(scene\\,${(0.6 - sensitivity * 0.0055).toFixed(3)})`;
      const filters = [select && `select='${select}'`, width && `scale='min(${width},iw)':-2:flags=lanczos`, 'showinfo'].filter(Boolean);
      const target = folder ? resolve(folder) : besides(input, '-frames', '');
      await mkdir(target, { recursive: true });
      const temp = path.join(target, `.part-${process.pid}-${Date.now()}`);
      await mkdir(temp);
      const codec = { png: [], jpg: ['-q:v', '3'], webp: ['-quality', '90'] }[format];
      try {
        const { code, log } = await ffmpeg([...cut.before, '-i', input, ...cut.after, '-vf', filters.join(','), '-fps_mode', 'vfr', '-frames:v', String(MAX_FRAMES), '-an', ...codec, path.join(temp, `%06d.${format}`)]);
        if (code !== 0) throw new Error(`ffmpeg could not read ${file}:\n${log.trim().split('\n').slice(-3).join('\n')}`);
        // showinfo prints each written frame's time, in order.
        const times = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => offset + Number(m[1]));
        const written = (await readdir(temp)).sort();
        const base = path.parse(input).name;
        const names = [];
        for (let i = 0; i < written.length; i++) {
          const name = `${base}-${stamp(times[i] ?? offset + i)}.${format}`;
          const to = path.join(target, name);
          if (!overwrite && (await exists(to))) throw new Error(`${to} already exists (pass overwrite: true to replace it)`);
          await rename(path.join(temp, written[i]), to);
          names.push(name);
        }
        return reply(`Wrote ${names.length} frame(s) to ${target}:\n${names.slice(0, 50).join('\n')}${names.length > 50 ? `\n... ${names.length - 50} more` : ''}`);
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    },
  );

  server.registerTool(
    'video_remove_background',
    {
      title: 'Remove a video background by its colour',
      description:
        'Keys out a plain background (green screen, blue screen, a plain wall) with ffmpeg on this machine. The colour is found from the edges of the first frame, or given as hex. ' +
        'Writes a transparent WebM (VP9 with alpha, for video editors and the web) or an MP4 on a new background colour; the sound is kept. ' +
        'For people or objects in front of an ordinary background, use the AI version on app.ionelul.com/video-background-remover. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        color: z.string().regex(/^#?[0-9a-fA-F]{6}$/).optional().describe('Background colour to remove, e.g. "#00b140" (default: detected from the frame edges)'),
        tolerance: z.number().min(1).max(100).optional().describe('How far from the colour still counts as background (default 30)'),
        softness: z.number().min(0).max(100).optional().describe('Edge softness (default 10)'),
        background: z.string().regex(/^#?[0-9a-fA-F]{6}$/).optional().describe('Put the subject on this colour and write MP4; omit for a transparent WebM'),
        output: z.string().optional().describe('Default: <name>-transparent.webm or <name>-background.mp4 next to the video'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe('Seconds'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, color, tolerance = 30, softness = 10, background, output, start, end, overwrite }) => {
      const input = resolve(file);
      const info = await probe(input);
      if (!info.hasVideo) throw new Error(`${file} has no video track`);
      const cut = clip(start, end, info.duration);
      let key = color?.replace('#', '').toLowerCase();
      if (!key) {
        // A small copy of the first frame, as raw RGBA, for the edge colour.
        const w = 160;
        const h = Math.max(2, Math.round((info.height / info.width) * w / 2) * 2);
        const raw = await new Promise((done, fail) => {
          const { child, closed } = pipeFfmpeg([...cut.before, '-i', input, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], 'ignore');
          const chunks = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          closed.then(() => done(Buffer.concat(chunks)), fail);
        });
        const rgb = detectKeyColor({ data: raw, width: w, height: h });
        key = rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
      }
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(key.slice(i, i + 2), 16));
      // The background's tint on hair and edges is taken out for green and blue screens.
      const despill = g > r && g > b ? ',despill=type=green' : b > r && b > g ? ',despill=type=blue' : '';
      const keyer = `colorkey=0x${key}:${(tolerance / 200).toFixed(3)}:${(softness / 200).toFixed(3)}${despill}`;
      const transparent = !background;
      const target = output ? resolve(output) : besides(input, transparent ? '-transparent' : '-background', transparent ? '.webm' : '.mp4');
      const sound = info.hasAudio ? ['-map', '0:a:0', ...(transparent ? AUDIO_CODEC.opus('medium') : AUDIO_CODEC.aac('medium'))] : [];
      const args = transparent
        ? [...cut.after, '-map', '0:v:0', '-vf', `format=rgba,${keyer},format=yuva420p`, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-auto-alt-ref', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', ...sound]
        : [
            ...cut.after,
            '-filter_complex',
            `[0:v]format=rgba,${keyer}[fg];color=c=0x${background.replace('#', '')}:s=${info.width}x${info.height}:r=${info.fps || 25}[bg];[bg][fg]overlay=shortest=1:format=auto,format=yuv420p[v]`,
            '-map',
            '[v]',
            ...VIDEO_CODEC.h264('medium'),
            ...sound,
            '-movflags',
            '+faststart',
          ];
      const size = await encode(input, target, { muxer: transparent ? 'webm' : 'mp4', before: cut.before, after: args, overwrite });
      return reply(`Wrote ${target}: background #${key} removed${transparent ? ' (transparent VP9)' : ` and replaced with ${background}`}, ${seconds(cut.length || info.duration)}, ${kb(size)}`);
    },
  );

  server.registerTool(
    'video_remove_watermark',
    {
      title: 'Remove a watermark from a video',
      description:
        'Removes a logo, channel watermark, date stamp or burnt-in text that stays in the same place, with ffmpeg on this machine. ' +
        'Give the areas in video pixels, or omit them and a static watermark is found by comparing frames from across the video. ' +
        'smooth fills each area from its surroundings (ffmpeg delogo), blur hides it under a blur. Writes an MP4; the sound is kept. ' +
        'For an AI fill that rebuilds texture, use app.ionelul.com/video-watermark-remover. Needs ffmpeg installed.',
      inputSchema: {
        file: z.string(),
        regions: z
          .array(z.object({ x: z.number().int().min(0), y: z.number().int().min(0), width: z.number().int().min(1), height: z.number().int().min(1) }))
          .optional()
          .describe('Areas to clean, in pixels of the upright video (default: found automatically)'),
        method: z.enum(['smooth', 'blur']).optional().describe('smooth (default) fills the area, blur hides it'),
        output: z.string().optional().describe('Default: <name>-clean.mp4 next to the video'),
        start: time.optional().describe('Seconds'),
        end: time.optional().describe('Seconds'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, regions, method = 'smooth', output, start, end, overwrite }) => {
      const input = resolve(file);
      const info = await probe(input);
      if (!info.hasVideo) throw new Error(`${file} has no video track`);
      const [width, height] = info.turned ? [info.height, info.width] : [info.width, info.height];
      const cut = clip(start, end, info.duration);
      let areas = regions;
      if (!areas?.length) {
        const w = Math.min(WATERMARK_WIDTH, width);
        const h = Math.max(2, Math.round(((height / width) * w) / 2) * 2);
        const rate = WATERMARK_SAMPLES / Math.max(0.5, info.duration ?? WATERMARK_SAMPLES);
        const raw = await new Promise((done, fail) => {
          const { child, closed } = pipeFfmpeg(['-i', input, '-vf', `fps=${rate.toFixed(4)},scale=${w}:${h}`, '-frames:v', String(WATERMARK_SAMPLES), '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], 'ignore');
          const chunks = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          closed.then(() => done(Buffer.concat(chunks)), fail);
        });
        const size = w * h * 4;
        const samples = [];
        for (let offset = 0; offset + size <= raw.length; offset += size) samples.push(new Uint8ClampedArray(raw.subarray(offset, offset + size)));
        const found = detectStatic(samples, w, h);
        if (!found.share) throw new Error('No watermark that stays in place was found. Pass its regions in pixels.');
        if (found.share > 0.2) throw new Error(`Over a fifth of the frame stays the same (a still camera?), so a watermark can't be told from the scene. Pass its regions in pixels.`);
        const scale = width / w;
        areas = maskRegions(found.mask, w).map((r) => ({ x: Math.floor(r.x * scale), y: Math.floor(r.y * scale), width: Math.ceil(r.width * scale), height: Math.ceil(r.height * scale) }));
      }
      // delogo needs a 1 px border of picture around each area.
      const boxes = areas.map((r) => {
        const x = Math.min(Math.max(1, r.x), width - 3);
        const y = Math.min(Math.max(1, r.y), height - 3);
        return { x, y, width: Math.max(2, Math.min(r.width - (x - r.x), width - 1 - x)), height: Math.max(2, Math.min(r.height - (y - r.y), height - 1 - y)) };
      });
      let filter;
      if (method === 'smooth') filter = `[0:v]${boxes.map((b) => `delogo=x=${b.x}:y=${b.y}:w=${b.width}:h=${b.height}`).join(',')},format=yuv420p[v]`;
      else {
        const radius = Math.max(2, Math.round(Math.min(width, height) * 0.015));
        const parts = [`[0:v]split=${boxes.length + 1}[base]${boxes.map((_, i) => `[c${i}]`).join('')}`];
        boxes.forEach((b, i) => {
          const r = Math.max(1, Math.min(radius, Math.floor(Math.min(b.width, b.height) / 2) - 1));
          parts.push(`[c${i}]crop=${b.width}:${b.height}:${b.x}:${b.y},boxblur=${r}:2[b${i}]`);
        });
        let last = 'base';
        boxes.forEach((b, i) => {
          parts.push(`[${last}][b${i}]overlay=${b.x}:${b.y}[o${i}]`);
          last = `o${i}`;
        });
        parts.push(`[${last}]format=yuv420p[v]`);
        filter = parts.join(';');
      }
      const target = output ? resolve(output) : besides(input, '-clean', '.mp4');
      const sound = info.hasAudio ? ['-map', '0:a:0', ...AUDIO_CODEC.aac('high')] : [];
      const args = [...cut.after, '-filter_complex', filter, '-map', '[v]', ...VIDEO_CODEC.h264('high'), ...sound, '-movflags', '+faststart'];
      const size = await encode(input, target, { muxer: 'mp4', before: cut.before, after: args, overwrite });
      const list = boxes.map((b) => `${b.width}x${b.height} at ${b.x},${b.y}`).join('; ');
      return reply(`Wrote ${target}: ${boxes.length} area(s) ${method === 'smooth' ? 'filled' : 'blurred'}${regions?.length ? '' : ' (found automatically)'} (${list}), ${seconds(cut.length || info.duration)}, ${kb(size)}`);
    },
  );
}
