/**
 * Click-to-select in a Web Worker with EdgeTAM (Apache-2.0), a Segment
 * Anything 2 made for phones: the image is encoded once (the slow part),
 * then each click is decoded into a mask in a few tens of milliseconds.
 * Its encoder peaks at ~0.5 GB; SlimSAM's global attention needed ~2 GB,
 * and iOS silently reloaded the tab. The 8-bit encoder returns empty masks,
 * so it is fp16 (~18 MB with the 8-bit decoder), cached by the browser.
 *
 * Messages in:  { type: 'embed', id, width, height, rgba: Uint8ClampedArray }
 *               { type: 'decode', id, points: [{ x, y, label }] }   x, y in 0-1; label 1 = object, 0 = not
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'result', id, width?, height?, mask?: Uint8Array (1 = selected) }
 *               { type: 'error', id, message }
 */
import { AutoProcessor, EdgeTamModel, RawImage, Tensor, env } from '@huggingface/transformers';

const MODEL = 'onnx-community/EdgeTAM-ONNX';

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

const files = new Map();
const progress_callback = (event) => {
  if (event.status !== 'progress' || !event.total) return;
  files.set(event.file, [event.loaded, event.total]);
  let loaded = 0;
  let total = 0;
  for (const [l, t] of files.values()) {
    loaded += l;
    total += t;
  }
  self.postMessage({ type: 'download', loaded, total });
};

let loading = null;
function load() {
  loading ??= Promise.all([
    EdgeTamModel.from_pretrained(MODEL, {
      dtype: { vision_encoder: 'fp16', prompt_encoder_mask_decoder: 'q8' },
      device: 'wasm',
      progress_callback,
    }),
    AutoProcessor.from_pretrained(MODEL, { progress_callback }),
  ]).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

let current = null; // { inputs, embeddings, width, height }

async function embed({ width, height, rgba }) {
  const [model, processor] = await load();
  const image = new RawImage(rgba, width, height, 4).rgb();
  const inputs = await processor(image);
  const embeddings = await model.get_image_embeddings(inputs);
  current = { inputs, embeddings, width, height };
}

async function decode(points) {
  const [model, processor] = await load();
  const { inputs, embeddings, width, height } = current;
  // Points go in at the size the processor resized the image to.
  const [rh, rw] = inputs.reshaped_input_sizes[0];
  const input_points = new Tensor('float32', points.flatMap((p) => [p.x * rw, p.y * rh]), [1, 1, points.length, 2]);
  const input_labels = new Tensor('int64', points.map((p) => BigInt(p.label)), [1, 1, points.length]);
  const outputs = await model({ ...embeddings, input_points, input_labels });
  const [masks] = await processor.post_process_masks(outputs.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
  // Three candidate masks; keep the one the model is surest of.
  const scores = outputs.iou_scores.data;
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  const size = width * height;
  const mask = new Uint8Array(masks.data.subarray(best * size, (best + 1) * size));
  return { width, height, mask };
}

self.addEventListener('message', async ({ data }) => {
  try {
    if (data.type === 'embed') {
      await embed(data);
      self.postMessage({ type: 'result', id: data.id });
    } else if (data.type === 'decode') {
      const result = await decode(data.points);
      self.postMessage({ type: 'result', id: data.id, ...result }, [result.mask.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
