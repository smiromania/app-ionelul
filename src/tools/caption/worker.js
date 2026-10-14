/**
 * Image descriptions in a Web Worker with Florence-2 base (Microsoft, MIT),
 * ONNX by onnx-community, through Transformers.js on ONNX Runtime's WASM
 * backend. 4-bit weights (8-bit for the token embeddings), ~215 MB from the
 * Hugging Face hub, cached by the browser. It writes English; the page
 * translates the result when another language is wanted.
 *
 * Messages in:  { type: 'caption', id, width, height, rgba: Uint8ClampedArray, detail: 'short' | 'detailed' | 'full' }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'result', id, text }
 *               { type: 'error', id, message }
 */
import { AutoProcessor, Florence2ForConditionalGeneration, RawImage, env } from '@huggingface/transformers';

const MODEL = 'onnx-community/Florence-2-base-ft';
const TASKS = { short: '<CAPTION>', detailed: '<DETAILED_CAPTION>', full: '<MORE_DETAILED_CAPTION>' };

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
    Florence2ForConditionalGeneration.from_pretrained(MODEL, {
      device: 'wasm',
      dtype: { embed_tokens: 'q8', vision_encoder: 'q4', encoder_model: 'q4', decoder_model_merged: 'q4' },
      progress_callback,
    }),
    AutoProcessor.from_pretrained(MODEL, { progress_callback }),
  ]).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Florence's stock openings ("In this image we can see …") add nothing to alt text. */
function tidy(text) {
  const trimmed = text
    .replace(/<\/?s>|<pad>/g, '')
    .trim()
    .replace(/^(in this (image|picture|photo),?\s*(we can see|there (is|are)|i can see)?|the (image|picture|photo) (shows|depicts|features|is of))\s*/i, '');
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

async function caption({ width, height, rgba, detail }) {
  const [model, processor] = await load();
  const image = new RawImage(rgba, width, height, 4).rgb();
  const task = TASKS[detail] ?? TASKS.short;
  const inputs = await processor(image, processor.construct_prompts(task));
  const ids = await model.generate({ ...inputs, max_new_tokens: detail === 'full' ? 200 : 100 });
  const decoded = processor.batch_decode(ids, { skip_special_tokens: false })[0];
  return tidy(processor.post_process_generation(decoded, task, image.size)[task]);
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'caption') return;
  try {
    self.postMessage({ type: 'result', id: data.id, text: await caption(data) });
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
