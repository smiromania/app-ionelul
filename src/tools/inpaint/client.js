import { isLowMemoryDevice } from '../device';

/** Promise wrapper around the inpainting worker (imported dynamically by the page). */
export function createInpainter({ onDownload, onProgress }) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'progress') onProgress?.(data);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data.rgba);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });

  return {
    /**
     * Fills the marked pixels. `rgba` and `mask` are transferred: pass copies.
     * @returns {Promise<Uint8ClampedArray>} the filled RGBA pixels
     */
    inpaint(width, height, rgba, mask) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'inpaint', id, width, height, rgba, mask, lowMemory: isLowMemoryDevice() }, [rgba.buffer, mask.buffer]);
      });
    },
    terminate() {
      worker.terminate();
    },
  };
}
