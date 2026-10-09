/**
 * AI upscaling in a Web Worker with Swin2SR (Apache-2.0), 8-bit quantized
 * (~20 MB per model), on ONNX Runtime's WASM backend.
 *
 * The image is processed in tiles: each tile is upscaled with a margin of
 * context around it and only its centre is kept, so tiles join without
 * seams while memory stays small whatever the image size.
 *
 * Messages in:  { type: 'upscale', id, model, width, height, rgb: Uint8Array }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', id, done, total }
 *               { type: 'result', id, width, height, rgba: Uint8ClampedArray }
 *               { type: 'error', id, message }
 */
import { RawImage, env, pipeline } from '@huggingface/transformers';
import { MODELS } from './models';

/** Kept part of each tile, and the context added around it, in input pixels. */
const CORE = 112;
const PAD = 16;

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

const pipelines = new Map();
const files = new Map();

function getPipeline(key) {
  if (!pipelines.has(key)) {
    const promise = pipeline('image-to-image', MODELS[key].id, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (event) => {
        if (event.status === 'progress' && event.total) {
          files.set(event.file, [event.loaded, event.total]);
          let loaded = 0;
          let total = 0;
          for (const [l, t] of files.values()) {
            loaded += l;
            total += t;
          }
          self.postMessage({ type: 'download', loaded, total });
        }
      },
    }).catch((error) => {
      pipelines.delete(key);
      throw error;
    });
    pipelines.set(key, promise);
  }
  return pipelines.get(key);
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'upscale') return;
  const { id, model, width: W, height: H, rgb } = data;
  try {
    const upscaler = await getPipeline(model);
    const s = MODELS[model].scale;
    const OW = W * s;
    const OH = H * s;
    const out = new Uint8ClampedArray(OW * OH * 4);
    const cols = Math.ceil(W / CORE);
    const rows = Math.ceil(H / CORE);
    const total = cols * rows;
    let done = 0;
    self.postMessage({ type: 'progress', id, done, total });

    for (let ty = 0; ty < H; ty += CORE) {
      for (let tx = 0; tx < W; tx += CORE) {
        const coreW = Math.min(CORE, W - tx);
        const coreH = Math.min(CORE, H - ty);
        const x0 = Math.max(0, tx - PAD);
        const y0 = Math.max(0, ty - PAD);
        const x1 = Math.min(W, tx + coreW + PAD);
        const y1 = Math.min(H, ty + coreH + PAD);
        const tw = x1 - x0;
        const th = y1 - y0;

        const tile = new Uint8ClampedArray(tw * th * 3);
        for (let y = 0; y < th; y++) {
          const src = ((y0 + y) * W + x0) * 3;
          tile.set(rgb.subarray(src, src + tw * 3), y * tw * 3);
        }
        const result = await upscaler(new RawImage(tile, tw, th, 3));
        const rw = result.width;
        const rc = result.channels;
        const px = result.data;

        // Copy the core back; the model may pad its output, so index by its width.
        const offX = (tx - x0) * s;
        const offY = (ty - y0) * s;
        for (let y = 0; y < coreH * s; y++) {
          let o = ((ty * s + y) * OW + tx * s) * 4;
          let i = ((offY + y) * rw + offX) * rc;
          for (let x = 0; x < coreW * s; x++, o += 4, i += rc) {
            out[o] = px[i];
            out[o + 1] = px[i + 1];
            out[o + 2] = px[i + 2];
            out[o + 3] = 255;
          }
        }
        done++;
        self.postMessage({ type: 'progress', id, done, total });
      }
    }
    self.postMessage({ type: 'result', id, width: OW, height: OH, rgba: out }, [out.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
});
