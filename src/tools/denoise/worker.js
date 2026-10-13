/**
 * Background-noise removal in a Web Worker with RNNoise (Xiph.Org, BSD;
 * WebAssembly build by Shiguredo, Apache-2.0): a small neural network that
 * tells speech from noise (fans, traffic, hum, keyboard) 10 ms at a time and
 * turns the noise down. It works on 48 kHz mono, 480 samples per frame, in
 * 16-bit sample units.
 *
 * Messages in:  { type: 'denoise', id, samples: Float32Array (48 kHz mono, -1..1), amount: 0-1 }
 * Messages out: { type: 'progress', id, done }   share 0-1
 *               { type: 'result', id, samples }
 *               { type: 'error', id, message }
 */
import { Rnnoise } from '@shiguredo/rnnoise-wasm';

let loading = null;

async function denoise(id, samples, amount) {
  loading ??= Rnnoise.load();
  const rnnoise = await loading;
  const state = rnnoise.createDenoiseState();
  const size = rnnoise.frameSize;
  const frame = new Float32Array(size);
  const out = new Float32Array(samples.length);
  try {
    for (let start = 0; start < samples.length; start += size) {
      frame.fill(0);
      const end = Math.min(samples.length, start + size);
      for (let i = start; i < end; i++) frame[i - start] = samples[i] * 32768;
      state.processFrame(frame);
      // A blend with the original keeps some room tone when `amount` is below 1.
      for (let i = start; i < end; i++) out[i] = (frame[i - start] / 32768) * amount + samples[i] * (1 - amount);
      if (start % (size * 500) === 0) self.postMessage({ type: 'progress', id, done: start / samples.length });
    }
  } finally {
    state.destroy();
  }
  return out;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'denoise') return;
  try {
    const samples = await denoise(data.id, data.samples, data.amount ?? 1);
    self.postMessage({ type: 'result', id: data.id, samples }, [samples.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
