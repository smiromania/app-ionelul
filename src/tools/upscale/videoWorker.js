/**
 * Video frame upscaling in a Web Worker with Real-ESRGAN's compact models
 * (BSD-3-Clause, public/models/upscale/), on ONNX Runtime Web: its WebGPU
 * build when the browser has a GPU adapter, else the plain WASM build that the
 * watermark remover also uses (the WebGPU build can't fall back by itself).
 *
 * Frames are processed in tiles with a margin of context, so GPU memory stays
 * small whatever the frame size and the tiles join without seams.
 *
 * Messages in:  { type: 'init', model }
 *               { type: 'upscale', id, width, height, rgba: Uint8ClampedArray }
 * Messages out: { type: 'ready', backend: 'webgpu' | 'wasm' }
 *               { type: 'download', loaded, total }
 *               { type: 'result', id, width, height, rgba: Uint8ClampedArray }
 *               { type: 'error', id?, message }
 */

const SCALE = 4;
/** Kept part of each tile and the context around it, in input pixels. */
const CORE = 256;
const PAD = 24;
const GPU_WASM = '/onnxruntime-webgpu/ort-wasm-simd-threaded.asyncify.wasm.gz';
const CPU_WASM = '/onnxruntime/ort-wasm-simd-threaded.wasm';

let ort = null;
let session = null;

/** Downloads a file with progress, un-gzipping it when the server has not. */
async function download(url, gzipped) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  // A server that undoes the gzip itself reports the compressed length, so it is no use for progress.
  const total = response.headers.get('Content-Encoding') ? 0 : Number(response.headers.get('Content-Length')) || 0;
  const chunks = [];
  let loaded = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    self.postMessage({ type: 'download', url, loaded, total });
  }
  let blob = new Blob(chunks);
  if (gzipped) {
    const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    if (magic[0] === 0x1f && magic[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  }
  return blob;
}

async function init(model) {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  const onnx = download(`/models/upscale/${model}.onnx`, false);
  if (adapter) {
    ort = await import('onnxruntime-web/webgpu');
    const wasm = await download(GPU_WASM, true);
    ort.env.wasm.wasmPaths = { wasm: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) };
  } else {
    ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.wasmPaths = { wasm: new URL(CPU_WASM, self.location.origin).href };
  }
  ort.env.logLevel = 'error';
  const bytes = new Uint8Array(await (await onnx).arrayBuffer());
  session = await ort.InferenceSession.create(bytes, { executionProviders: [adapter ? 'webgpu' : 'wasm'] });
  return adapter ? 'webgpu' : 'wasm';
}

async function upscale(width, height, rgba) {
  const W = width * SCALE;
  const out = new Uint8ClampedArray(W * height * SCALE * 4);
  for (let ty = 0; ty < height; ty += CORE) {
    for (let tx = 0; tx < width; tx += CORE) {
      const coreW = Math.min(CORE, width - tx);
      const coreH = Math.min(CORE, height - ty);
      const x0 = Math.max(0, tx - PAD);
      const y0 = Math.max(0, ty - PAD);
      const tw = Math.min(width, tx + coreW + PAD) - x0;
      const th = Math.min(height, ty + coreH + PAD) - y0;

      const plane = tw * th;
      const input = new Float32Array(3 * plane);
      for (let y = 0; y < th; y++) {
        let i = ((y0 + y) * width + x0) * 4;
        for (let x = 0; x < tw; x++, i += 4) {
          const p = y * tw + x;
          input[p] = rgba[i] / 255;
          input[plane + p] = rgba[i + 1] / 255;
          input[2 * plane + p] = rgba[i + 2] / 255;
        }
      }
      const result = await session.run({ input: new ort.Tensor('float32', input, [1, 3, th, tw]) });
      const px = await result.output.getData(true);
      const ow = tw * SCALE;
      const oplane = ow * th * SCALE;

      const offX = (tx - x0) * SCALE;
      const offY = (ty - y0) * SCALE;
      for (let y = 0; y < coreH * SCALE; y++) {
        let o = ((ty * SCALE + y) * W + tx * SCALE) * 4;
        let i = (offY + y) * ow + offX;
        for (let x = 0; x < coreW * SCALE; x++, o += 4, i++) {
          out[o] = px[i] * 255;
          out[o + 1] = px[oplane + i] * 255;
          out[o + 2] = px[2 * oplane + i] * 255;
          out[o + 3] = 255;
        }
      }
    }
  }
  return out;
}

self.addEventListener('message', async ({ data }) => {
  try {
    if (data.type === 'init') self.postMessage({ type: 'ready', backend: await init(data.model) });
    else if (data.type === 'upscale') {
      const rgba = await upscale(data.width, data.height, data.rgba);
      self.postMessage({ type: 'result', id: data.id, width: data.width * SCALE, height: data.height * SCALE, rgba }, [rgba.buffer]);
    }
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
