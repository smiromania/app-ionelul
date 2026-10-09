/**
 * Promise wrapper around the upscaling worker. Imported dynamically by the
 * page, so transformers.js is never touched during prerendering.
 */
export function createUpscaler({ onDownload, onProgress }) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'progress') onProgress?.(data);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });

  return {
    /** @returns {Promise<{ width: number, height: number, rgba: Uint8ClampedArray }>} */
    upscale(model, width, height, rgb) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'upscale', id, model, width, height, rgb }, [rgb.buffer]);
      });
    },
    terminate() {
      worker.terminate();
      for (const request of pending.values()) request.reject(new Error('cancelled'));
      pending.clear();
    },
  };
}
