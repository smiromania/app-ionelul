/** Promise wrapper around the NER worker (imported dynamically by the page). */
const MODEL_FILE = 'https://huggingface.co/Xenova/bert-base-multilingual-cased-ner-hrl/resolve/main/onnx/model_quantized.onnx';

/** Whether the model is already in the browser's cache, so it can run without asking. */
export async function isModelCached() {
  try {
    const cache = await caches.open('transformers-cache');
    return Boolean(await cache.match(MODEL_FILE));
  } catch {
    return false;
  }
}

export function createFinder({ onDownload, onProgress }) {
  const worker = new Worker(new URL('./ner.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'progress') onProgress?.(data);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data.entities);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });

  return {
    /** @returns {Promise<Array<{ start, end, label, score }>>} */
    find: (text) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'find', id, text });
      }),
    terminate: () => worker.terminate(),
  };
}
