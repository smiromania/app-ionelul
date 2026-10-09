/**
 * Video and audio conversion with mediabunny, on top of the browser's WebCodecs.
 * The library is loaded on demand, so a page only pays for it when a file is converted.
 */
const load = () => import('mediabunny');

export const supported = () => typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';

export const VIDEO_ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.3gp';
export const MEDIA_ACCEPT = `${VIDEO_ACCEPT},audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac`;

/** Reads length and size of a file without decoding it. */
export async function probe(file) {
  const mb = await load();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const [video, audio, duration] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.computeDuration()]);
    return { duration, width: video?.displayWidth ?? 0, height: video?.displayHeight ?? 0, hasVideo: Boolean(video), hasAudio: Boolean(audio) };
  } finally {
    input.dispose();
  }
}

const QUALITY = { high: 'QUALITY_HIGH', medium: 'QUALITY_MEDIUM', low: 'QUALITY_LOW' };

function makeFormat(mb, kind) {
  switch (kind) {
    case 'webm':
      return new mb.WebMOutputFormat();
    case 'mp3':
      return new mb.Mp3OutputFormat();
    case 'wav':
      return new mb.WavOutputFormat();
    case 'ogg':
      return new mb.OggOutputFormat();
    default:
      return new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
  }
}

/** Which audio formats this browser can write. */
export async function audioSupport() {
  const mb = await load();
  const [aac, opus] = await Promise.all([mb.canEncodeAudio('aac'), mb.canEncodeAudio('opus')]);
  return { mp3: true, wav: true, m4a: aac, ogg: opus };
}

/**
 * Prepares a conversion. `kind` is mp4, webm, mp3, wav, m4a or ogg.
 * Returns { valid, run(), cancel() }; run() resolves to { blob, ext }.
 */
export async function prepare(file, { kind, trim, video, audio, onProgress }) {
  const mb = await load();
  if (kind === 'mp3' && !(await mb.canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();

  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const format = makeFormat(mb, kind);
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format, target });
  const options = { input, output, showWarnings: false };
  if (trim && (trim.start > 0 || Number.isFinite(trim.end))) options.trim = trim;
  if (video) options.video = video.quality ? { ...video, quality: mb[QUALITY[video.quality]] } : video;
  if (audio) options.audio = audio;
  const conversion = await mb.Conversion.init(options);
  conversion.onProgress = onProgress;

  return {
    valid: conversion.isValid,
    async run() {
      try {
        await conversion.execute();
        return { blob: new Blob([target.buffer], { type: kind === 'm4a' ? 'audio/mp4' : format.mimeType }), ext: kind === 'm4a' ? 'm4a' : format.fileExtension.replace('.', '') };
      } finally {
        input.dispose();
      }
    },
    cancel: () => conversion.cancel(),
  };
}

export const isCanceled = (error) => error?.name === 'ConversionCanceledError' || /cancel/i.test(error?.message ?? '');
