/**
 * Old-photo restoration models in a Web Worker, on ONNX Runtime Web (its
 * WebGPU build when the browser has a GPU adapter, else the WASM build), as
 * exported by FaceFusion:
 *
 * - DeOldify "artistic" (MIT, 255 MB): colours a black-and-white photo. It
 *   sees a grey copy at `size` x `size` px (0-255 in, 0-255 RGB out); only its
 *   colour (Lab a and b) is kept and laid over the full-size photo's own
 *   lightness, so no detail is lost.
 * - GFPGAN 1.4 (Apache-2.0, 340 MB): redraws a blurry or damaged face. It
 *   takes an aligned 512 x 512 face in RGB scaled to -1..1 and returns the
 *   same.
 *
 * The models come from the Hugging Face hub once and are kept in Cache
 * Storage; the photo never leaves this worker.
 *
 * Messages in:  { type: 'colorize', id, size, small: Uint8ClampedArray (size², RGBA), width, height, rgba }
 *               { type: 'face', id, rgba: Uint8ClampedArray (512², RGBA) }
 * Messages out: { type: 'download', model, loaded, total }
 *               { type: 'backend', backend: 'webgpu' | 'wasm' }
 *               { type: 'result', id, rgba }
 *               { type: 'error', id, message }
 */
import { MODELS } from './models';

const CACHE = 'restore-models-v1';
const GPU_WASM = '/onnxruntime-webgpu/ort-wasm-simd-threaded.asyncify.wasm.gz';
const CPU_WASM = '/onnxruntime/ort-wasm-simd-threaded.wasm';

let runtime = null;
/** ONNX Runtime with the best backend this browser has; WebGPU's own WASM is gzipped on this site. */
function getRuntime() {
  runtime ??= (async () => {
    const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
    if (adapter) {
      try {
        const ort = await import('onnxruntime-web/webgpu');
        const response = await fetch(GPU_WASM);
        let blob = await response.blob();
        const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        if (magic[0] === 0x1f && magic[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
        ort.env.wasm.wasmPaths = { wasm: URL.createObjectURL(new Blob([blob], { type: 'application/wasm' })) };
        ort.env.logLevel = 'error';
        return { ort, backend: 'webgpu' };
      } catch (error) {
        console.warn('WebGPU runtime failed, using WASM', error);
      }
    }
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.wasmPaths = { wasm: new URL(CPU_WASM, self.location.origin).href };
    ort.env.logLevel = 'error';
    return { ort, backend: 'wasm' };
  })();
  return runtime;
}

async function fetchModel(key) {
  const { url, bytes: expected } = MODELS[key];
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
  } catch {
    cache = null; // No Cache Storage (private mode): download every time.
  }
  // See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
  const response = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`Model download failed (${response.status})`);
  const total = Number(response.headers.get('content-length')) || expected;
  const bytes = new Uint8Array(total);
  let loaded = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value, loaded);
    loaded += value.length;
    self.postMessage({ type: 'download', model: key, loaded, total });
  }
  const data = loaded === total ? bytes : bytes.slice(0, loaded);
  try {
    await cache?.put(url, new Response(data, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    // Quota exceeded: it still works, it just downloads again next time.
  }
  return data;
}

const sessions = new Map();
function getSession(key) {
  if (!sessions.has(key)) {
    const promise = (async () => {
      const [{ ort, backend }, bytes] = await Promise.all([getRuntime(), fetchModel(key)]);
      self.postMessage({ type: 'backend', backend });
      try {
        return { ort, session: await ort.InferenceSession.create(bytes, { executionProviders: [backend] }) };
      } catch (error) {
        if (backend !== 'webgpu') throw error;
        // A model too big for this GPU, or a driver problem: the CPU always works.
        console.warn('WebGPU session failed, using WASM', error);
        runtime = null;
        const wasm = await import('onnxruntime-web/wasm');
        wasm.env.wasm.wasmPaths = { wasm: new URL(CPU_WASM, self.location.origin).href };
        return { ort: wasm, session: await wasm.InferenceSession.create(bytes, { executionProviders: ['wasm'] }) };
      }
    })().catch((error) => {
      sessions.delete(key);
      throw error;
    });
    sessions.set(key, promise);
  }
  return sessions.get(key);
}

// --- sRGB <-> CIE Lab (D65) ---------------------------------------------------

const LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fInv = (t) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
const gamma = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function toLab(r, g, b) {
  const R = LINEAR[r];
  const G = LINEAR[g];
  const B = LINEAR[b];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function fromLab(L, a, b, out, o) {
  const y = (L + 16) / 116;
  const X = 0.95047 * fInv(a / 500 + y);
  const Y = fInv(y);
  const Z = 1.08883 * fInv(y - b / 200);
  out[o] = gamma(3.2406 * X - 1.5372 * Y - 0.4986 * Z);
  out[o + 1] = gamma(-0.9689 * X + 1.8758 * Y + 0.0415 * Z);
  out[o + 2] = gamma(0.0557 * X - 0.204 * Y + 1.057 * Z);
}

async function colorize({ size, small, width, height, rgba }) {
  const { ort, session } = await getSession('colorize');
  const plane = size * size;
  const input = new Float32Array(3 * plane);
  for (let p = 0; p < plane; p++) {
    const grey = 0.299 * small[p * 4] + 0.587 * small[p * 4 + 1] + 0.114 * small[p * 4 + 2];
    input[p] = input[plane + p] = input[2 * plane + p] = grey;
  }
  const result = await session.run({ input: new ort.Tensor('float32', input, [1, 3, size, size]) });
  const out = await result.output.getData(true);
  // The colour of the small result, as Lab a/b.
  const A = new Float32Array(plane);
  const B = new Float32Array(plane);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let p = 0; p < plane; p++) {
    const [, a, b] = toLab(clamp(out[p]), clamp(out[plane + p]), clamp(out[2 * plane + p]));
    A[p] = a;
    B[p] = b;
  }
  // Every full-size pixel keeps its lightness and takes the colour from the
  // small result, sampled bilinearly.
  const sx = size / width;
  const sy = size / height;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(size - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(size - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(size - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(size - 1, x0 + 1);
      const wx = fx - x0;
      const i00 = y0 * size + x0;
      const i01 = y0 * size + x1;
      const i10 = y1 * size + x0;
      const i11 = y1 * size + x1;
      const a = (A[i00] * (1 - wx) + A[i01] * wx) * (1 - wy) + (A[i10] * (1 - wx) + A[i11] * wx) * wy;
      const b = (B[i00] * (1 - wx) + B[i01] * wx) * (1 - wy) + (B[i10] * (1 - wx) + B[i11] * wx) * wy;
      const o = (y * width + x) * 4;
      const [L] = toLab(rgba[o], rgba[o + 1], rgba[o + 2]);
      fromLab(L, a, b, rgba, o);
    }
  }
  return rgba;
}

const FACE = 512;
async function face({ rgba }) {
  const { ort, session } = await getSession('face');
  const plane = FACE * FACE;
  const input = new Float32Array(3 * plane);
  for (let p = 0; p < plane; p++) {
    input[p] = rgba[p * 4] / 127.5 - 1;
    input[plane + p] = rgba[p * 4 + 1] / 127.5 - 1;
    input[2 * plane + p] = rgba[p * 4 + 2] / 127.5 - 1;
  }
  const result = await session.run({ input: new ort.Tensor('float32', input, [1, 3, FACE, FACE]) });
  const out = await result.output.getData(true);
  const pixels = new Uint8ClampedArray(plane * 4);
  for (let p = 0; p < plane; p++) {
    pixels[p * 4] = (out[p] + 1) * 127.5;
    pixels[p * 4 + 1] = (out[plane + p] + 1) * 127.5;
    pixels[p * 4 + 2] = (out[2 * plane + p] + 1) * 127.5;
    pixels[p * 4 + 3] = 255;
  }
  return pixels;
}

self.addEventListener('message', async ({ data }) => {
  try {
    const rgba = data.type === 'colorize' ? await colorize(data) : data.type === 'face' ? await face(data) : null;
    if (rgba) self.postMessage({ type: 'result', id: data.id, rgba }, [rgba.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
