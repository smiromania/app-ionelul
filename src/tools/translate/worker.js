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
import { runSteps } from './run';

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

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'translate') return;
  const { id } = data;
  try {
    const chunks = await runSteps(data.chunks, data.steps, {
      getPipeline,
      Tensor,
      onChunk: (done, total) => self.postMessage({ type: 'progress', id, done, total }),
    });
    self.postMessage({ type: 'result', id, chunks });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
});
