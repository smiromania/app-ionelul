import { createClient } from '../onnx/client';

export function createSeparator(onEvent) {
  const client = createClient(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), onEvent);
  return {
    /** `left` and `right` are copied, so the caller keeps them. */
    separate(left, right) {
      const l = left.slice();
      const r = right.slice();
      return client.call({ type: 'separate', left: l, right: r }, [l.buffer, r.buffer]);
    },
    terminate: client.terminate,
  };
}
