/**
 * Any video to any container and codec. The browser's WebCodecs (through
 * mediabunny) do the work when they can, and copy streams that need no
 * re-encode; files or codecs they can't handle go through ffmpeg.wasm.
 */
import { describe, open } from './ffmpeg';

const load = () => import('mediabunny');

/** Encode targets per container, plus what mediabunny can copy into it. */
export const CONTAINERS = {
  mp4: { label: 'MP4', video: ['avc', 'hevc', 'vp9', 'av1'], audio: ['aac', 'opus', 'mp3', 'flac'], muxer: 'mp4', mime: 'video/mp4' },
  mkv: { label: 'MKV', video: ['avc', 'hevc', 'vp9', 'av1', 'vp8'], audio: ['aac', 'opus', 'mp3', 'flac', 'vorbis', 'pcm-s16'], muxer: 'matroska', mime: 'video/x-matroska', anyCopy: true },
  mov: { label: 'MOV', video: ['avc', 'hevc'], audio: ['aac', 'mp3', 'pcm-s16'], muxer: 'mov', mime: 'video/quicktime' },
  webm: { label: 'WebM', video: ['vp9', 'av1', 'vp8'], audio: ['opus', 'vorbis'], muxer: 'webm', mime: 'video/webm' },
  ts: { label: 'MPEG-TS', video: ['avc', 'hevc'], audio: ['aac', 'mp3'], muxer: 'mpegts', mime: 'video/mp2t' },
  avi: { label: 'AVI', video: ['avc'], audio: ['mp3', 'pcm-s16'], muxer: 'avi', mime: 'video/x-msvideo', anyCopy: true, ffmpegOnly: true },
};

export const VIDEO_LABELS = { avc: 'H.264 (AVC)', hevc: 'H.265 (HEVC)', vp9: 'VP9', av1: 'AV1', vp8: 'VP8', prores: 'ProRes', vvc: 'H.266 (VVC)' };
export const AUDIO_LABELS = { aac: 'AAC', opus: 'Opus', mp3: 'MP3', flac: 'FLAC', vorbis: 'Vorbis', 'pcm-s16': 'PCM (WAV)', ac3: 'AC-3', eac3: 'E-AC-3', dts: 'DTS' };

export const ACCEPT = 'video/*,.mp4,.mov,.m4v,.mkv,.webm,.avi,.wmv,.flv,.ts,.mts,.m2ts,.mpg,.mpeg,.3gp,.ogv,.vob,.266,.vvc';

// ffmpeg codec names -> the ids above.
const FROM_FFMPEG = { h264: 'avc', hevc: 'hevc', vp9: 'vp9', av1: 'av1', vp8: 'vp8', prores: 'prores', vvc: 'vvc', aac: 'aac', opus: 'opus', mp3: 'mp3', vorbis: 'vorbis', flac: 'flac', ac3: 'ac3', eac3: 'eac3', dts: 'dts', pcm_s16le: 'pcm-s16' };
const VVC_IDS = ['vvc1', 'vvi1', 'V_MPEGI/ISO/VVC', 51];

const FF_VIDEO = {
  avc: (q) => ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', { high: '20', medium: '24', low: '30' }[q], '-pix_fmt', 'yuv420p'],
  hevc: (q) => ['-c:v', 'libx265', '-preset', 'ultrafast', '-crf', { high: '24', medium: '28', low: '32' }[q], '-pix_fmt', 'yuv420p'],
  vp9: (q) => ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-crf', { high: '30', medium: '36', low: '42' }[q], '-b:v', '0'],
  vp8: (q) => ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-crf', { high: '8', medium: '16', low: '30' }[q], '-b:v', '8M'],
};
const FF_AUDIO = {
  aac: (q) => ['-c:a', 'aac', '-b:a', { high: '192k', medium: '128k', low: '96k' }[q]],
  opus: (q) => ['-c:a', 'libopus', '-b:a', { high: '160k', medium: '112k', low: '64k' }[q]],
  mp3: (q) => ['-c:a', 'libmp3lame', '-q:a', { high: '2', medium: '4', low: '6' }[q]],
  vorbis: (q) => ['-c:a', 'libvorbis', '-q:a', { high: '6', medium: '4', low: '2' }[q]],
  flac: () => ['-c:a', 'flac'],
  'pcm-s16': () => ['-c:a', 'pcm_s16le'],
};
const QUALITY = { high: 'QUALITY_HIGH', medium: 'QUALITY_MEDIUM', low: 'QUALITY_LOW' };

export const supported = () => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';

const ISOBMFF_COPY = ['avc', 'hevc', 'vp9', 'av1', 'vp8', 'prores', 'aac', 'opus', 'mp3', 'vorbis', 'flac', 'ac3', 'eac3', 'dts', 'pcm-s16'];
const COPY = { mp4: ISOBMFF_COPY, mov: ISOBMFF_COPY, webm: ['vp9', 'av1', 'vp8', 'opus', 'vorbis'], ts: ['avc', 'hevc', 'aac', 'mp3', 'ac3', 'eac3', 'dts'] };

/** Whether the original stream can go into `container` as it is. */
export function canCopy(container, codec) {
  if (!codec || codec === 'unknown') return false;
  return Boolean(CONTAINERS[container].anyCopy) || COPY[container].includes(codec);
}

/**
 * Container, codecs, size and length. Read by mediabunny when it knows the
 * file, else by ffmpeg.wasm (`engine` says which).
 */
export async function probe(file, { onProgress } = {}) {
  const mb = await load();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const format = await input.getFormat();
    const [video, audio, duration] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.computeDuration()]);
    if (video || audio) {
      const vvc = video && !video.codec && VVC_IDS.includes(await video.getInternalCodecId());
      return {
        engine: 'native',
        container: format.name,
        duration,
        videoCodec: vvc ? 'vvc' : (video?.codec ?? (video ? 'unknown' : null)),
        audioCodec: audio?.codec ?? (audio ? 'unknown' : null),
        width: video?.displayWidth ?? 0,
        height: video?.displayHeight ?? 0,
      };
    }
  } catch {
    // Not a container mediabunny reads: ffmpeg below.
  } finally {
    input.dispose();
  }

  const ffmpeg = await open(file, { onProgress });
  try {
    const info = describe((await ffmpeg.exec(['-i', ffmpeg.input])).log);
    if (!info.videoCodec && !info.audioCodec) throw Object.assign(new Error('unreadable'), { code: 'unreadable' });
    const id = (codec) => (codec ? (FROM_FFMPEG[codec] ?? codec) : null);
    return { ...info, engine: 'ffmpeg', container: info.container?.toUpperCase(), videoCodec: id(info.videoCodec), audioCodec: id(info.audioCodec) };
  } finally {
    ffmpeg.close();
  }
}

/**
 * Prepares a conversion. `video` and `audio` are a codec id, 'copy', or
 * (audio only) 'none'. Returns { engine, run(), cancel() }; run() resolves to
 * { blob, ext }. Throws `code: 'unsupported'` when no engine can do it.
 */
export async function prepare(file, info, { container, video, audio, height, quality = 'medium', onProgress }) {
  if (!CONTAINERS[container].ffmpegOnly && info.engine === 'native') {
    const native = await prepareNative(file, info, { container, video, audio, height, quality, onProgress });
    if (native) return native;
  }
  if (video === 'av1') throw Object.assign(new Error('AV1 encoding needs browser support'), { code: 'unsupported' });
  return prepareFfmpeg(file, { container, video, audio, height, quality, source: info.videoCodec, hasAudio: Boolean(info.audioCodec), onProgress });
}

/** The WebCodecs route, or null when a track would be lost on it. */
async function prepareNative(file, info, { container, video, audio, height, quality, onProgress }) {
  const mb = await load();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const format = {
    mp4: () => new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
    mov: () => new mb.MovOutputFormat({ fastStart: 'in-memory' }),
    mkv: () => new mb.MkvOutputFormat(),
    webm: () => new mb.WebMOutputFormat(),
    ts: () => new mb.MpegTsOutputFormat(),
  }[container]();
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format, target });
  const encode = (codec) => ({ codec, forceTranscode: true, quality: mb[QUALITY[quality]] });
  const conversion = await mb.Conversion.init({
    input,
    output,
    showWarnings: false,
    // Shifting timestamps keeps AAC's negative start (encoder priming) copyable; "forced" turns any other
    // copy failure into a discarded track, so the stream falls back to ffmpeg instead of being silently re-encoded.
    copy: { shiftTolerance: Infinity, mode: video === 'copy' && (audio === 'copy' || audio === 'none') ? 'forced' : 'preferred' },
    video: video === 'copy' ? {} : { ...encode(video), ...(height && height < info.height ? { height } : {}) },
    audio: audio === 'none' ? { discard: true } : audio === 'copy' ? {} : encode(audio),
  });
  const lost = conversion.discardedTracks.filter((track) => track.reason !== 'discarded_by_user' && !track.reason.startsWith('max_track_count'));
  if (!conversion.isValid || lost.length) {
    input.dispose();
    return null;
  }
  conversion.onProgress = (share) => onProgress?.('convert', share);
  return {
    engine: 'native',
    async run() {
      try {
        await conversion.execute();
        return { blob: new Blob([target.buffer], { type: CONTAINERS[container].mime }), ext: container };
      } finally {
        input.dispose();
      }
    },
    cancel: () => conversion.cancel(),
  };
}

function prepareFfmpeg(file, { container, video, audio, height, quality, source, hasAudio, onProgress }) {
  let ffmpeg = null;
  let canceled = false;
  return {
    engine: 'ffmpeg',
    async run() {
      ffmpeg = await open(file, { onProgress });
      try {
        if (canceled) throw Object.assign(new Error('canceled'), { name: 'ConversionCanceledError' });
        const out = `out.${container}`;
        const args = ['-i', ffmpeg.input, '-map_metadata', '-1'];
        if (source) {
          args.push('-map', '0:v:0');
          if (video === 'copy') args.push('-c:v', 'copy');
          else {
            args.push(...FF_VIDEO[video](quality));
            if (height) args.push('-vf', `scale=-2:'min(${height},ih)'`);
          }
          if ((container === 'mp4' || container === 'mov') && (video === 'hevc' || (video === 'copy' && source === 'hevc'))) args.push('-tag:v', 'hvc1');
        }
        if (hasAudio && audio !== 'none') args.push('-map', '0:a:0', ...(audio === 'copy' ? ['-c:a', 'copy'] : FF_AUDIO[audio](quality)));
        if (container === 'mp4' || container === 'mov') args.push('-movflags', '+faststart');
        args.push('-strict', 'experimental', '-f', CONTAINERS[container].muxer, out);
        const { code, log } = await ffmpeg.exec(args);
        if (canceled) throw Object.assign(new Error('canceled'), { name: 'ConversionCanceledError' });
        if (code !== 0) {
          console.error(log);
          throw Object.assign(new Error(`ffmpeg exited with ${code}`), { code: 'failed' });
        }
        return { blob: new Blob([await ffmpeg.readFile(out)], { type: CONTAINERS[container].mime }), ext: container };
      } finally {
        ffmpeg.close();
      }
    },
    cancel() {
      canceled = true;
      ffmpeg?.close();
    },
  };
}

export const isCanceled = (error) => error?.name === 'ConversionCanceledError' || /cancel|terminat/i.test(error?.message ?? '');
