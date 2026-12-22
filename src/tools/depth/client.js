import { createClient } from '../onnx/client';

export function createDepth(onEvent) {
  const client = createClient(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), onEvent);
  return { estimate: (image) => client.call({ type: 'depth', image }, [image.data.buffer]), terminate: client.terminate };
}
