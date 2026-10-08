/**
 * Runs background segmentation in a Web Worker so it never blocks the page.
 *
 * Messages in:  { type: 'segment', id, image }  (image: ImageData at the model's input size)
 * Messages out: { type: 'progress', file, loaded, total }
 *               { type: 'ready' }  model loaded, inference starting
 *               { type: 'result', id, width, height, mask }  (mask: Uint8Array, 0-255)
 *               { type: 'error', id, message }
 *
 * Model: ormbg (Apache-2.0), an ISNet-based background remover, 8-bit
 * quantized (~45 MB), on ONNX Runtime's WASM backend. It runs in every browser;
 * with cross-origin isolation (see public/_headers) it uses all CPU threads.
 *
 * Why not BiRefNet on WebGPU (better on hair and fine detail): the stock ONNX
 * export has Concat/Split nodes wider than WebGPU's storage-buffer limit, so it
 * fails on every GPU, and on WASM it overflows the 4 GB heap. A re-exported
 * fp16 graph exists but needs shader-f16 and couldn't be verified yet.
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

let segmenterPromise = null;

function getSegmenter() {
  segmenterPromise ??= pipeline('image-segmentation', MODEL, {
    device: 'wasm',
    dtype: 'q8',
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
  }).catch((error) => {
    segmenterPromise = null; // allow a retry
    throw error;
  });
  return segmenterPromise;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'segment') return;
  try {
    const segmenter = await getSegmenter();
    self.postMessage({ type: 'ready' });
    const { data: pixelsIn, width, height } = data.image;
    const [{ mask }] = await segmenter(new RawImage(pixelsIn, width, height, 4));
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
