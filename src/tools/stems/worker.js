/**
 * Splits a song into drums, bass, other and vocals with HTDemucs on ONNX
 * Runtime (see separate.js).
 *
 * Messages in:  { type: 'separate', id, left, right }  Float32Array, 44.1 kHz
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', done, total }
 *               { type: 'result', id, stems: [{ left, right }], backend }  in STEMS order
 *               { type: 'error', id, message }
 */
import { fetchModel, loadRuntime } from '../onnx/runtime';
import { MODEL } from './model';
import { runSegment, separate } from './separate';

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

async function run(data) {
  let engine = await getSession();
  const segment = async (left, right) => {
    try {
      return await runSegment(engine, left, right);
    } catch (error) {
      if (engine.backend !== 'webgpu') throw error;
      // Out of GPU memory or a driver problem: the CPU is slow but always works.
      console.warn('WebGPU failed, using WASM', error);
      session = null;
      engine = await getSession(false);
      return runSegment(engine, left, right);
    }
  };
  const stems = await separate(data.left, data.right, segment, (done, total) => self.postMessage({ type: 'progress', done, total }));
  return { stems, backend: engine.backend };
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'separate') return;
  try {
    const { stems, backend } = await run(data);
    self.postMessage({ type: 'result', id: data.id, stems, backend }, stems.flatMap((stem) => [stem.left.buffer, stem.right.buffer]));
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
