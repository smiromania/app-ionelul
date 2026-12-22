/** Decoding, mixing and saving the audio of the vocal remover and the AI voice. */
import { zipSync } from 'fflate';

/** Any audio, or a video's sound, as 44.1 kHz stereo; null when the browser can't read it. */
export async function decodeStereo(blob, rate) {
  const audio = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await blob.arrayBuffer());
  const left = audio.getChannelData(0);
  return { left, right: audio.numberOfChannels > 1 ? audio.getChannelData(1) : left, duration: audio.duration };
}

/** The stems at their gains, summed; turned down only if the sum would clip. */
export function mixStems(stems, gains) {
  const length = stems[0].left.length;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  let peak = 0;
  stems.forEach((stem, s) => {
    if (!gains[s]) return;
    for (let i = 0; i < length; i++) {
      left[i] += stem.left[i] * gains[s];
      right[i] += stem.right[i] * gains[s];
    }
  });
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  if (peak > 1)
    for (let i = 0; i < length; i++) {
      left[i] /= peak;
      right[i] /= peak;
    }
  return { left, right };
}

function wav(channels, rate) {
  const frames = channels[0].length;
  const view = new DataView(new ArrayBuffer(44 + frames * channels.length * 2));
  const text = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + frames * channels.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels.length * 2, true);
  view.setUint16(32, channels.length * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, frames * channels.length * 2, true);
  let offset = 44;
  for (let i = 0; i < frames; i++)
    for (const channel of channels) {
      const sample = Math.max(-1, Math.min(1, channel[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

/** `channels` (one or two Float32Array) as a WAV or MP3 file. */
export async function encodeAudio(channels, rate, format) {
  const file = wav(channels, rate);
  if (format === 'wav') return file;
  const { prepare } = await import('../media/convert');
  const job = await prepare(file, { kind: 'mp3', audio: { bitrate: 192_000 } });
  return (await job.run()).blob;
}

/** Files ([name, blob]) in one uncompressed ZIP. */
export async function zipBlobs(files) {
  const entries = await Promise.all(files.map(async ([name, blob]) => [name, new Uint8Array(await blob.arrayBuffer())]));
  return new Blob([zipSync(Object.fromEntries(entries), { level: 0 })], { type: 'application/zip' });
}

/** The loudest sample in each of `count` equal slices, for drawing a waveform. */
export function peaks(samples, count) {
  const out = new Float32Array(count);
  const size = samples.length / count;
  for (let b = 0; b < count; b++) {
    const end = Math.floor((b + 1) * size);
    for (let i = Math.floor(b * size); i < end; i += 8) out[b] = Math.max(out[b], Math.abs(samples[i]));
  }
  return out;
}
