/** Promise wrapper around the SlimSAM worker (imported dynamically by the page). */
export function createSelector({ onDownload }) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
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

  const call = (message, transfer = []) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...message, id }, transfer);
    });
  };

  return {
    /** Encodes the image the clicks will refer to. `rgba` is transferred: pass a copy. */
    embed: (width, height, rgba) => call({ type: 'embed', width, height, rgba }, [rgba.buffer]),
    /**
     * The object under the points (x, y in 0-1, label 1 = part of it, 0 = not).
     * @returns {Promise<{ width: number, height: number, mask: Uint8Array }>}
     */
    select: (points) => call({ type: 'decode', points }),
    terminate: () => worker.terminate(),
  };
}
