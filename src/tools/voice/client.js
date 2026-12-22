import { createClient } from '../onnx/client';

export function createVoice(onEvent) {
  const client = createClient(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), onEvent);
  return { speak: (options) => client.call({ type: 'speak', ...options }), terminate: client.terminate };
}
