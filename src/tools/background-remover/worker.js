/**
 * Runs background segmentation in a Web Worker so it never blocks the page.
 *
 * Messages in:  { type: 'segment', id, image }  (image: ImageData at the model's input size)
 * Messages out: { type: 'backend', device, mb }  chosen backend and its download size
 *               { type: 'progress', file, loaded, total }
 *               { type: 'ready' }  model loaded, inference starting
 *               { type: 'result', id, width, height, mask }  (mask: Uint8Array, 0-255)
 *               { type: 'error', id, message }
 *
 * Model: ormbg (Apache-2.0), an ISNet-based background remover. With WebGPU and
 * shader-f16 it runs the fp16 weights (~88 MB) on the GPU, about 8x faster than
 * the CPU at the same quality. Otherwise, or if WebGPU fails, it runs the 8-bit
 * weights (~45 MB) on ONNX Runtime's WASM backend, which works in every browser;
 * with cross-origin isolation (see public/_headers) it uses all CPU threads.
 * The 8-bit weights on WebGPU are no faster than WASM, hence fp16 there.
 *
 * Why not BiRefNet_lite (MIT; far better on low-contrast subjects): its graph
 * has Split/Concat nodes wider than WebGPU's storage-buffer limit. Even with
 * those rewritten into narrow ones it overflows the 4 GB WASM heap on WebGPU
 * and on WASM, and its input size is fixed at 1024x1024.
 *
 * The model comes from the Hugging Face hub and the ONNX Runtime WASM from
 * jsDelivr (~27 MB, over Cloudflare's 25 MiB per-file limit). Both are cached
 * by the browser after the first visit. The image itself never leaves this
 * worker.
 */
import { RawImage, env, pipeline } from '@huggingface/transformers';

const MODEL = 'onnx-community/ormbg-ONNX';

env.allowLocalModels = false;

// Hugging Face answers 404 (with no CORS headers) to any request whose
// Referer is a *.workers.dev URL, which broke every Cloudflare preview
// deploy. Model files don't need a referrer, so never send one.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

const GPU = { device: 'webgpu', dtype: 'fp16', mb: 88 };
const CPU = { device: 'wasm', dtype: 'q8', mb: 45 };

let segmenterPromise = null;
let useGpu = null; // decided on first load; false for good after a WebGPU failure

async function hasF16Gpu() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    return Boolean(adapter?.features.has('shader-f16'));
  } catch {
    return false;
  }
}

async function load() {
  useGpu ??= await hasF16Gpu();
  const { device, dtype, mb } = useGpu ? GPU : CPU;
  self.postMessage({ type: 'backend', device, mb });
  return pipeline('image-segmentation', MODEL, {
    device,
    dtype,
    // Graph optimizations constant-fold the 8-bit weights into fp32 copies:
    // about 800 MB more peak memory in WebKit, enough to crash iOS tabs.
    session_options: { graphOptimizationLevel: 'disabled' },
    progress_callback: (event) => {
      if (event.status === 'progress' && event.total) {
        self.postMessage({
          type: 'progress',
          file: event.file,
          loaded: event.loaded,
          total: event.total,
        });
      }
    },
  });
}

function getSegmenter() {
  segmenterPromise ??= load().catch((error) => {
    segmenterPromise = null; // allow a retry
    throw error;
  });
  return segmenterPromise;
}

async function segment(image) {
  const segmenter = await getSegmenter();
  self.postMessage({ type: 'ready' });
  return segmenter(image);
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'segment') return;
  try {
    const { data: pixelsIn, width, height } = data.image;
    const image = new RawImage(pixelsIn, width, height, 4);
    let output;
    try {
      output = await segment(image);
    } catch (error) {
      if (!useGpu) throw error;
      // Drivers and limits can still fail where the adapter check passed.
      console.warn('WebGPU failed, falling back to WASM', error);
      const failed = await segmenterPromise?.catch(() => null);
      failed?.dispose();
      segmenterPromise = null;
      useGpu = false;
      output = await segment(image);
    }
    const [{ mask }] = output;
    // Single-channel, at the input size; the page scales it to the full image.
    const pixels = new Uint8Array(mask.data);
    self.postMessage(
      { type: 'result', id: data.id, width: mask.width, height: mask.height, mask: pixels },
      [pixels.buffer],
    );
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
