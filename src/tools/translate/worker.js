/**
 * Machine translation in a Web Worker with Transformers.js: OPUS-MT models
 * (Helsinki-NLP, CC-BY-4.0) and M2M100 (Meta, MIT), 8-bit, on ONNX Runtime's
 * WASM backend. Text goes through each step of the route in turn (e.g.
 * German -> English -> Romanian), one chunk at a time.
 *
 * Messages in:  { type: 'translate', id, chunks: string[], steps: [{ model, prefix?, src?, tgt? }] }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', id, done, total }   chunks over all steps
 *               { type: 'result', id, chunks: string[] }
 *               { type: 'error', id, message }
 */
import { Tensor, env, pipeline } from '@huggingface/transformers';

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

const pipelines = new Map();
function getPipeline(model) {
  if (!pipelines.has(model)) {
    const promise = pipeline('translation', model, { device: 'wasm', dtype: 'q8', progress_callback }).catch((error) => {
      pipelines.delete(model);
      throw error;
    });
    pipelines.set(model, promise);
  }
  return pipelines.get(model);
}

async function translate(id, chunks, steps) {
  // Curly apostrophes trip up the OPUS-MT tokenizers ("tomorrow’s" -> "tomorrow, s").
  let current = chunks.map((chunk) => chunk.replace(/[’‘]/g, "'"));
  const total = chunks.length * steps.length;
  let done = 0;
  self.postMessage({ type: 'progress', id, done, total });
  for (const step of steps) {
    const translator = await getPipeline(step.model);
    const next = [];
    if (step.prefix) {
      // Multi-target OPUS models need a target token such as >>pt<< first, which
      // Transformers.js' Marian tokenizer splits up: it is put in by id instead,
      // one chunk at a time (batches would need padding, which this model mishandles).
      const prefixId = translator.tokenizer._tokenizer.token_to_id(step.prefix);
      for (const text of current) {
        const ids = [prefixId, ...translator.tokenizer.encode(text)];
        const input_ids = new Tensor('int64', ids.map(BigInt), [1, ids.length]);
        const attention_mask = new Tensor('int64', ids.map(() => 1n), [1, ids.length]);
        const output = await translator.model.generate({ input_ids, attention_mask, max_new_tokens: 512 });
        next.push(translator.tokenizer.batch_decode(output, { skip_special_tokens: true })[0]);
        self.postMessage({ type: 'progress', id, done: ++done, total });
      }
    } else {
      // One chunk per call: batches are padded, and padded inputs come back with
      // garbage after the translation (repeats, other languages).
      const options = { max_new_tokens: 512, ...(step.src ? { src_lang: step.src, tgt_lang: step.tgt } : {}) };
      for (const text of current) {
        const [output] = await translator(text, options);
        next.push(output.translation_text);
        self.postMessage({ type: 'progress', id, done: ++done, total });
      }
    }
    current = next;
  }
  return current;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'translate') return;
  try {
    // Blank chunks (empty lines kept for layout) are not sent to the model.
    const keep = data.chunks.map((chunk) => chunk.trim() !== '');
    const result = await translate(
      data.id,
      data.chunks.filter((_, i) => keep[i]),
      data.steps,
    );
    let k = 0;
    self.postMessage({ type: 'result', id: data.id, chunks: data.chunks.map((chunk, i) => (keep[i] ? result[k++] : chunk)) });
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
