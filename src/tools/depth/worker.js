/**
 * How far each part of a photo is, with Depth Anything V2 Small (Apache-2.0)
 * on Transformers.js: 16-bit weights on WebGPU (50 MB), 8-bit on WASM (27 MB).
 *
 * Messages in:  { type: 'depth', id, image: ImageData }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'result', id, width, height, depth: Uint8Array }  255 = nearest
 *               { type: 'error', id, message }
 */
import { RawImage, env, pipeline } from '@huggingface/transformers';

const MODEL = 'onnx-community/depth-anything-v2-small';

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

let estimator = null;
let gpu = null;
async function getEstimator() {
  gpu ??= Boolean((await navigator.gpu?.requestAdapter().catch(() => null))?.features.has('shader-f16'));
  estimator ??= pipeline('depth-estimation', MODEL, {
    device: gpu ? 'webgpu' : 'wasm',
    dtype: gpu ? 'fp16' : 'q8',
    progress_callback: (event) => {
      if (event.status === 'progress' && event.total && event.file.endsWith('.onnx')) self.postMessage({ type: 'download', loaded: event.loaded, total: event.total });
    },
  }).catch((error) => {
    estimator = null;
    throw error;
  });
  return estimator;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'depth') return;
  try {
    const { data: pixels, width, height } = data.image;
    const image = new RawImage(pixels, width, height, 4).rgb();
    let output;
    try {
      output = await (await getEstimator())(image);
    } catch (error) {
      if (!gpu) throw error;
      console.warn('WebGPU failed, using WASM', error);
      gpu = false;
      estimator = null;
      output = await (await getEstimator())(image);
    }
    const depth = Uint8Array.from(output.depth.data);
    self.postMessage({ type: 'result', id: data.id, width: output.depth.width, height: output.depth.height, depth }, [depth.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
