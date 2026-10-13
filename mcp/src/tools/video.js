import { spawn } from 'node:child_process';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { besides, exists, resolve } from '../io.js';
import { SCALE, upscaler } from '../upscale.js';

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
const UPSCALE_SECONDS = 60;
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
}
