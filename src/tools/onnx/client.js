/**
 * Promise wrapper for a worker that answers { id, type: 'result' | 'error' }
 * and reports { type: 'download' | 'progress', ... } on the way.
 */
export function createClient(worker, onEvent) {
  const pending = new Map();
  let nextId = 0;
  const failAll = (error) => {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  worker.addEventListener('message', ({ data }) => {
    if (data.type !== 'result' && data.type !== 'error') {
      onEvent?.(data);
      return;
    }
    const request = pending.get(data.id);
    pending.delete(data.id);
    if (data.type === 'result') request?.resolve(data);
    else request?.reject(new Error(data.message));
  });
  worker.addEventListener('error', (event) => failAll(new Error(event.message)));
  return {
    call(message, transfer = []) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ ...message, id }, transfer);
      });
    },
    terminate() {
      worker.terminate();
      failAll(new Error('cancelled'));
    },
  };
}
