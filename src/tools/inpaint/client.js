import { isLowMemoryDevice } from '../device';

/** Promise wrapper around the inpainting worker (imported dynamically by the page). */
export function createInpainter({ onDownload, onProgress, threads, lowMemory = isLowMemoryDevice() } = {}) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;
  let busy = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'progress') onProgress?.(data);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      busy--;
      if (data.type === 'result') request?.resolve(data.rgba);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
    busy = 0;
  });

  return {
    /**
     * Fills the marked pixels. `rgba` and `mask` are transferred: pass copies.
     * @returns {Promise<Uint8ClampedArray>} the filled RGBA pixels
     */
    inpaint(width, height, rgba, mask) {
      const id = nextId++;
      busy++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'inpaint', id, width, height, rgba, mask, lowMemory, threads }, [rgba.buffer, mask.buffer]);
      });
    },
    /** Requests sent and not answered yet. */
    get busy() {
      return busy;
    },
    terminate() {
      worker.terminate();
    },
  };
}

/**
 * Several inpainting workers behind one inpaint(): each request goes to the
 * least busy one, so frames of a video are filled side by side. The first
 * worker downloads the model; the others start after its first answer and
 * take the model from the browser's cache instead of downloading it again.
 * With more than one worker, LaMa (about 1.4 GB each) is left out.
 */
export function createInpaintPool({ size = 1, threads, onDownload, onProgress } = {}) {
  const options = { onDownload, onProgress, threads, ...(size > 1 ? { lowMemory: true } : {}) };
  const workers = [createInpainter(options)];
  let warm = null;
  return {
    size,
    async inpaint(width, height, rgba, mask) {
      if (!warm) {
        warm = workers[0].inpaint(width, height, rgba, mask);
        const first = await warm;
        while (workers.length < size) workers.push(createInpainter(options));
        return first;
      }
      // Until the model is in the cache, everything waits for the first worker.
      if (workers.length < size) await warm.catch(() => {});
      const worker = workers.reduce((best, item) => (item.busy < best.busy ? item : best));
      return worker.inpaint(width, height, rgba, mask);
    },
    terminate() {
      for (const worker of workers) worker.terminate();
    },
  };
}
