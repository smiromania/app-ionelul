/**
 * Inpainting in a Web Worker with MI-GAN (MIT, Picsart AI Research): the
 * marked area is filled with what plausibly lies behind it, from the
 * surrounding picture. Used to remove watermarks, text and small objects.
 *
 * The exported "pipeline" model takes the image and mask as 8-bit pixels and
 * does its own pre- and post-processing; the mask is 0 where to fill and 255
 * where to keep. It works best on areas up to about 512 px, so a large mark
 * is filled tile by tile at full resolution: each tile is filled with some
 * context around it and only its centre is kept, and later tiles see the
 * earlier fills as context.
 *
 * The model (28 MB) comes from the Hugging Face hub and is kept in the
 * browser's Cache Storage; ONNX Runtime's WASM build is served from this
 * site (public/onnxruntime/). The image never leaves this worker.
 *
 * Messages in:  { type: 'inpaint', id, width, height, rgba: Uint8ClampedArray, mask: Uint8Array (1 = fill) }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', id, done, total }
 *               { type: 'result', id, rgba }
 *               { type: 'error', id, message }
 */
import * as ort from 'onnxruntime-web/wasm';

const MODEL_URL = 'https://huggingface.co/andraniksargsyan/migan/resolve/main/migan_pipeline_v2.onnx';
const MODEL_BYTES = 28_079_181;
const CACHE = 'inpaint-models-v1';
/** Kept part of each tile and the context around it, in image pixels. */
const CORE = 448;
const PAD = 96;
/** Half-width of the band refilled around tile edges in the second pass. */
const SEAM = 16;

ort.env.wasm.wasmPaths = { wasm: new URL('/onnxruntime/ort-wasm-simd-threaded.wasm', self.location.origin).href };

async function fetchModel() {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(MODEL_URL);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
  } catch {
    cache = null; // No Cache Storage (private mode): download every time.
  }
  // See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
  const response = await fetch(MODEL_URL, { referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`Model download failed (${response.status})`);
  const total = Number(response.headers.get('content-length')) || MODEL_BYTES;
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    self.postMessage({ type: 'download', loaded, total });
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    await cache?.put(MODEL_URL, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    // Quota exceeded: it still works, it just downloads again next time.
  }
  return bytes;
}

let sessionPromise = null;
function getSession() {
  sessionPromise ??= fetchModel()
    .then((bytes) => ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }))
    .catch((error) => {
      sessionPromise = null;
      throw error;
    });
  return sessionPromise;
}

/** Grows the mask by `radius` px (a square brush), to cover the soft edges of a mark. */
function dilate(mask, width, height, radius) {
  // Rows then columns: a pixel is kept if a marked one is within `radius`
  // on either side, found with one sweep each way.
  const spread = (src, count, length, at) => {
    const out = new Uint8Array(src.length);
    for (let line = 0; line < count; line++) {
      let last = -Infinity;
      for (let i = 0; i < length; i++) {
        if (src[at(line, i)]) last = i;
        if (i - last <= radius) out[at(line, i)] = 1;
      }
      let next = Infinity;
      for (let i = length - 1; i >= 0; i--) {
        if (src[at(line, i)]) next = i;
        if (next - i <= radius) out[at(line, i)] = 1;
      }
    }
    return out;
  };
  const rows = spread(mask, height, width, (y, x) => y * width + x);
  return spread(rows, width, height, (x, y) => y * width + x);
}

/** Tiles of CORE px from (ox, oy) over the box that contain some of the mask. */
function tilesOver(mask, width, [x0, y0, x1, y1], ox, oy) {
  const tiles = [];
  for (let ty = oy; ty <= y1; ty += CORE) {
    for (let tx = ox; tx <= x1; tx += CORE) {
      const core = [Math.max(tx, x0), Math.max(ty, y0), Math.min(tx + CORE, x1 + 1), Math.min(ty + CORE, y1 + 1)];
      let marked = false;
      for (let y = core[1]; y < core[3] && !marked; y++) {
        for (let x = core[0]; x < core[2]; x++) {
          if (mask[y * width + x]) {
            marked = true;
            break;
          }
        }
      }
      if (marked) tiles.push(core);
    }
  }
  return tiles;
}

/** Fills the masked pixels of one tile's core, with PAD px of context around it. */
async function fillTile(session, rgba, mask, width, height, [cx0, cy0, cx1, cy1]) {
  const rx0 = Math.max(0, cx0 - PAD);
  const ry0 = Math.max(0, cy0 - PAD);
  const rw = Math.min(width, cx1 + PAD) - rx0;
  const rh = Math.min(height, cy1 + PAD) - ry0;
  const n = rw * rh;
  const image = new Uint8Array(3 * n);
  const holes = new Uint8Array(n);
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const p = y * rw + x;
      const src = (ry0 + y) * width + rx0 + x;
      image[p] = rgba[src * 4];
      image[n + p] = rgba[src * 4 + 1];
      image[2 * n + p] = rgba[src * 4 + 2];
      holes[p] = mask[src] ? 0 : 255;
    }
  }
  const { result } = await session.run({
    image: new ort.Tensor('uint8', image, [1, 3, rh, rw]),
    mask: new ort.Tensor('uint8', holes, [1, 1, rh, rw]),
  });
  const out = result.data;
  for (let y = cy0; y < cy1; y++) {
    for (let x = cx0; x < cx1; x++) {
      const src = y * width + x;
      if (!mask[src]) continue;
      const p = (y - ry0) * rw + (x - rx0);
      rgba[src * 4] = out[p];
      rgba[src * 4 + 1] = out[n + p];
      rgba[src * 4 + 2] = out[2 * n + p];
    }
  }
}

async function inpaint(id, width, height, rgba, rawMask) {
  const session = await getSession();
  const mask = dilate(rawMask, width, height, Math.max(2, Math.round(Math.max(width, height) / 500)));

  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return rgba;
  const box = [x0, y0, x1, y1];

  const passes = [{ mask, tiles: tilesOver(mask, width, box, x0, y0) }];
  // Where two tiles meet, each was filled without seeing the other's fill,
  // which can leave a visible seam. A second pass, shifted by half a tile,
  // refills a narrow band around those edges from the middle of a tile.
  if (passes[0].tiles.length > 1) {
    const band = new Uint8Array(mask.length);
    for (let y = y0; y <= y1; y++) {
      const nearRow = (y - y0) % CORE < SEAM || CORE - ((y - y0) % CORE) <= SEAM;
      for (let x = x0; x <= x1; x++) {
        const nearCol = (x - x0) % CORE < SEAM || CORE - ((x - x0) % CORE) <= SEAM;
        const p = y * width + x;
        if (mask[p] && ((nearRow && y - y0 >= SEAM) || (nearCol && x - x0 >= SEAM))) band[p] = 1;
      }
    }
    passes.push({ mask: band, tiles: tilesOver(band, width, box, x0 - CORE / 2, y0 - CORE / 2) });
  }

  const total = passes.reduce((sum, pass) => sum + pass.tiles.length, 0);
  let done = 0;
  for (const pass of passes) {
    for (const tile of pass.tiles) {
      self.postMessage({ type: 'progress', id, done: done++, total });
      await fillTile(session, rgba, pass.mask, width, height, tile);
    }
  }
  self.postMessage({ type: 'progress', id, done: total, total });
  return rgba;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'inpaint') return;
  const { id, width, height, rgba, mask } = data;
  try {
    const result = await inpaint(id, width, height, rgba, mask);
    self.postMessage({ type: 'result', id, rgba: result }, [result.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
});
