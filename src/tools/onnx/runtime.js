/**
 * Shared by the workers that run plain ONNX models (stems, voice): ONNX
 * Runtime Web on WebGPU when the browser has it, else WASM, and model files
 * downloaded once and kept in Cache Storage.
 */
const GPU_WASM = '/onnxruntime-webgpu/ort-wasm-simd-threaded.asyncify.wasm.gz';
const CPU_WASM = '/onnxruntime/ort-wasm-simd-threaded.wasm';

async function cpuRuntime() {
  const ort = await import('onnxruntime-web/wasm');
  ort.env.wasm.wasmPaths = { wasm: new URL(CPU_WASM, self.location.origin).href };
  ort.env.logLevel = 'error';
  return { ort, backend: 'wasm' };
}

/** `gpu: false` always takes the WASM build. */
export async function loadRuntime({ gpu = true } = {}) {
  const adapter = gpu ? await navigator.gpu?.requestAdapter().catch(() => null) : null;
  if (adapter) {
    try {
      const ort = await import('onnxruntime-web/webgpu');
      let blob = await (await fetch(GPU_WASM)).blob();
      const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
      if (magic[0] === 0x1f && magic[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
      ort.env.wasm.wasmPaths = { wasm: URL.createObjectURL(new Blob([blob], { type: 'application/wasm' })) };
      ort.env.logLevel = 'error';
      return { ort, backend: 'webgpu' };
    } catch (error) {
      console.warn('WebGPU runtime failed, using WASM', error);
    }
  }
  return cpuRuntime();
}

/** The bytes at `url`, from Cache Storage after the first time. `onLoaded(bytes)` counts the download. */
export async function fetchModel(url, cacheName, onLoaded) {
  // No Cache Storage (private mode): it downloads every time.
  const cache = await self.caches?.open(cacheName).catch(() => null);
  const hit = await cache?.match(url).catch(() => null);
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    onLoaded?.(bytes.length);
    return bytes;
  }
  // See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
  const response = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`Model download failed (${response.status})`);
  const chunks = [];
  let loaded = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onLoaded?.(loaded);
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    await cache?.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    // Quota exceeded: it downloads again next time.
  }
  return bytes;
}
