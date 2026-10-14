/** Promise wrapper around the Florence-2 captioning worker (imported dynamically by the page). */
export function createCaptioner({ onDownload } = {}) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;
  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data.text);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });
  return {
    /** An English description of the picture; `rgba` is transferred. */
    caption(width, height, rgba, detail) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'caption', id, width, height, rgba, detail }, [rgba.buffer]);
      });
    },
    terminate() {
      worker.terminate();
      for (const request of pending.values()) request.reject(new Error('cancelled'));
      pending.clear();
    },
  };
}
