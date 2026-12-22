/**
 * Splits a song into drums, bass, other and vocals with HTDemucs on ONNX
 * Runtime. The song goes through in 7.8 s segments with a quarter overlap,
 * cross-faded; the model answers with a waveform and a spectrogram per stem,
 * which add up to the stem.
 *
 * Messages in:  { type: 'separate', id, left, right }  Float32Array, 44.1 kHz
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', done, total }
 *               { type: 'result', id, stems: [{ left, right }], backend }  in STEMS order
 *               { type: 'error', id, message }
 */
import { fetchModel, loadRuntime } from '../onnx/runtime';
import { MODEL, STEMS } from './model';
import { BINS, FRAMES, SEGMENT, analyse, synthesise } from './spectrum';

const STRIDE = Math.floor(SEGMENT * 0.75);

let session = null;
function getSession(gpu = true) {
  session ??= (async () => {
    const [runtime, bytes] = await Promise.all([
      loadRuntime({ gpu }),
      fetchModel(MODEL.url, 'stem-models-v1', (loaded) => self.postMessage({ type: 'download', loaded, total: MODEL.bytes })),
    ]);
    const make = ({ ort, backend }) => ort.InferenceSession.create(bytes, { executionProviders: [backend], graphOptimizationLevel: 'basic' });
    try {
      return { ...runtime, model: await make(runtime) };
    } catch (error) {
      if (runtime.backend !== 'webgpu') throw error;
      console.warn('WebGPU session failed, using WASM', error);
      const cpu = await loadRuntime({ gpu: false });
      return { ...cpu, model: await make(cpu) };
    }
  })().catch((error) => {
    session = null;
    throw error;
  });
  return session;
}

async function runSegment({ ort, model }, left, right) {
  const mix = new Float32Array(2 * SEGMENT);
  mix.set(left);
  mix.set(right, SEGMENT);
  const [mixName, specName] = model.inputNames;
  const output = await model.run({
    [mixName]: new ort.Tensor('float32', mix, [1, 2, SEGMENT]),
    [specName]: new ort.Tensor('float32', analyse(left, right), [1, 4, BINS, FRAMES]),
  });
  const tensors = Object.values(output);
  const wave = tensors.find((tensor) => tensor.dims.length === 4).data;
  const spec = tensors.find((tensor) => tensor.dims.length === 5).data;
  if (Number.isNaN(wave[0]) || Number.isNaN(spec[0])) throw new Error('The model gave no numbers');
  return STEMS.map((_, s) => {
    const l = wave.slice(s * 2 * SEGMENT, (s * 2 + 1) * SEGMENT);
    const r = wave.slice((s * 2 + 1) * SEGMENT, (s * 2 + 2) * SEGMENT);
    synthesise(spec, s * 4 * BINS * FRAMES, l, r);
    return [l, r];
  });
}

async function separate(left, right) {
  let engine = await getSession();
  const length = left.length;
  const stems = STEMS.map(() => ({ left: new Float32Array(length), right: new Float32Array(length) }));
  const weights = new Float32Array(length);
  const total = Math.max(1, Math.ceil((length - SEGMENT) / STRIDE) + 1);
  self.postMessage({ type: 'progress', done: 0, total });
  for (let n = 0; n < total; n++) {
    const start = n * STRIDE;
    const size = Math.min(SEGMENT, length - start);
    const l = new Float32Array(SEGMENT);
    const r = new Float32Array(SEGMENT);
    l.set(left.subarray(start, start + size));
    r.set(right.subarray(start, start + size));
    let parts;
    try {
      parts = await runSegment(engine, l, r);
    } catch (error) {
      if (engine.backend !== 'webgpu') throw error;
      // Out of GPU memory or a driver problem: the CPU is slow but always works.
      console.warn('WebGPU failed, using WASM', error);
      session = null;
      engine = await getSession(false);
      parts = await runSegment(engine, l, r);
    }
    for (let i = 0; i < size; i++) {
      const weight = Math.min(1, (i + 1) / (STRIDE / 2), (size - i) / (STRIDE / 2));
      weights[start + i] += weight;
      for (let s = 0; s < stems.length; s++) {
        stems[s].left[start + i] += parts[s][0][i] * weight;
        stems[s].right[start + i] += parts[s][1][i] * weight;
      }
    }
    self.postMessage({ type: 'progress', done: n + 1, total });
  }
  for (const stem of stems)
    for (let i = 0; i < length; i++) {
      stem.left[i] /= weights[i];
      stem.right[i] /= weights[i];
    }
  return { stems, backend: engine.backend };
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'separate') return;
  try {
    const { stems, backend } = await separate(data.left, data.right);
    self.postMessage({ type: 'result', id: data.id, stems, backend }, stems.flatMap((stem) => [stem.left.buffer, stem.right.buffer]));
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
