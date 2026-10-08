/**
 * Promise wrapper around the segmentation worker. Imported dynamically by the page
 * so neither the worker nor transformers.js is touched during prerendering.
 */
export function createSegmenter({ onBackend, onProgress, onReady }) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  const files = new Map(); // file -> { loaded, total }
  let nextId = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'backend') {
      files.clear(); // a WebGPU fallback starts a different download
      onBackend?.(data);
    } else if (data.type === 'ready') {
      onReady?.();
    } else if (data.type === 'progress') {
      files.set(data.file, { loaded: data.loaded, total: data.total });
      let loaded = 0;
      let total = 0;
      for (const file of files.values()) {
        loaded += file.loaded;
        total += file.total;
      }
      onProgress?.({ loaded, total });
    } else if (data.type === 'result' || data.type === 'error') {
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
    /**
     * @param {ImageData} image  Transferred: unusable by the caller afterwards.
     * @returns {Promise<{width: number, height: number, mask: Uint8Array}>}
     */
    segment(image) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'segment', id, image }, [image.data.buffer]);
      });
    },
    terminate() {
      worker.terminate();
    },
  };
}
