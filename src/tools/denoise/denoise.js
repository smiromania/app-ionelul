/**
 * Removes background noise from audio with RNNoise (see worker.js). The audio
 * is resampled to 48 kHz mono for the model and back to its own rate after.
 * Imported dynamically by the pages.
 */
const RATE = 48000;

/** `samples` (mono, at `rate`) resampled to `to` Hz with the browser's own resampler. */
async function resample(samples, rate, to) {
  if (rate === to) return samples;
  const length = Math.max(1, Math.round((samples.length * to) / rate));
  const context = new OfflineAudioContext(1, length, to);
  const buffer = context.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  return (await context.startRendering()).getChannelData(0);
}

let worker = null;
let nextId = 0;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }) => {
    const request = pending.get(data.id);
    if (!request) return;
    if (data.type === 'progress') request.onProgress?.(data.done);
    else {
      pending.delete(data.id);
      if (data.type === 'result') request.resolve(data.samples);
      else request.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });
  return worker;
}

/**
 * `samples` (mono, -1..1, at `rate` Hz) with the background noise turned
 * down; `amount` 0-1 blends with the original.
 * @returns {Promise<Float32Array>} at the same rate and length
 */
export async function denoise(samples, rate, { amount = 1, onProgress } = {}) {
  const input = await resample(samples, rate, RATE);
  const copy = new Float32Array(input);
  const id = nextId++;
  const cleaned = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ type: 'denoise', id, samples: copy, amount }, [copy.buffer]);
  });
  const back = await resample(cleaned, RATE, rate);
  // Resampling can be a sample off; keep the original length so timings match.
  const out = new Float32Array(samples.length);
  out.set(back.subarray(0, samples.length));
  return out;
}

/** A recording (any format the browser decodes) as 48 kHz mono samples. */
export async function decodeToMono(blob) {
  const context = new OfflineAudioContext(1, 1, RATE);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  if (audio.numberOfChannels === 1) return { samples: audio.getChannelData(0), rate: audio.sampleRate };
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return { samples: mono, rate: audio.sampleRate };
}

/** Mono samples as a 16-bit PCM WAV file. */
export function monoWav(samples, rate) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}
