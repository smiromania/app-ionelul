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
 * A wide hole (a whole object) is filled in one go at 512 px instead: tiles
 * inside it would have almost no picture to go on and invent unrelated
 * scenes. MI-GAN still grows new objects in such holes, so where memory
 * allows it is filled by LaMa (Apache-2.0, Samsung AI), made for large
 * holes: 208 MB and ~1.4 GB in use, too much for phones, which keep MI-GAN
 * and fill the hole a ring at a time from its edge (see peelMigan).
 *
 * The models come from the Hugging Face hub and are kept in the browser's
 * Cache Storage; ONNX Runtime's WASM build is served from this site
 * (public/onnxruntime/). The image never leaves this worker.
 *
 * Messages in:  { type: 'inpaint', id, width, height, rgba: Uint8ClampedArray, mask: Uint8Array (1 = fill), lowMemory, threads? }
 * Messages out: { type: 'download', model: 'migan' | 'lama', loaded, total }
 *               { type: 'progress', id, done, total }
 *               { type: 'result', id, rgba }
 *               { type: 'error', id, message }
 */
import * as ort from 'onnxruntime-web/wasm';

const MODELS = {
  migan: { url: 'https://huggingface.co/andraniksargsyan/migan/resolve/main/migan_pipeline_v2.onnx', bytes: 28_079_181 },
  lama: { url: 'https://huggingface.co/Carve/LaMa-ONNX/resolve/c3c0c9e468934d62e79c329e35d82dd09ff8c444/lama_fp32.onnx', bytes: 208_044_816 },
};
const CACHE = 'inpaint-models-v1';
/** Kept part of each tile and the context around it, in image pixels. */
const CORE = 448;
const PAD = 96;
/** Half-width of the band refilled around tile edges in the second pass. */
const SEAM = 16;
/** Longest side a wide hole and its surroundings are filled at; LaMa takes exactly this square. */
const COARSE = 512;
/** Most of a tile's area (with context) that can be hole before it is too little picture. */
const MAX_HOLE_SHARE = 0.5;

ort.env.wasm.wasmPaths = { wasm: new URL('/onnxruntime/ort-wasm-simd-threaded.wasm', self.location.origin).href };

async function fetchModel(model) {
  const { url, bytes: expected } = MODELS[model];
  let cache;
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
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    self.postMessage({ type: 'download', model, loaded, total });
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
    // Quota exceeded: it still works, it just downloads again next time.
  }
  return bytes;
}

const sessions = new Map();
function getSession(model = 'migan') {
  if (!sessions.has(model)) {
    const promise = fetchModel(model)
      .then((bytes) => ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }))
      .catch((error) => {
        sessions.delete(model);
        throw error;
      });
    sessions.set(model, promise);
  }
  return sessions.get(model);
}

/** MI-GAN: 8-bit planar RGB and a mask that is 0 in the hole, 8-bit out. */
async function runMigan(image, holes, w, h) {
  const session = await getSession('migan');
  const { result } = await session.run({
    image: new ort.Tensor('uint8', image, [1, 3, h, w]),
    mask: new ort.Tensor('uint8', holes, [1, 1, h, w]),
  });
  return result.data;
}

/** LaMa: RGB in 0-1 and a mask that is 1 in the hole, 0-255 out; always COARSE square. */
async function runLama(image, holes) {
  const session = await getSession('lama');
  const n = COARSE * COARSE;
  const input = new Float32Array(3 * n);
  for (let i = 0; i < 3 * n; i++) input[i] = image[i] / 255;
  const mask = new Float32Array(n);
  for (let p = 0; p < n; p++) mask[p] = holes[p] ? 0 : 1;
  const { output } = await session.run({
    image: new ort.Tensor('float32', input, [1, 3, COARSE, COARSE]),
    mask: new ort.Tensor('float32', mask, [1, 1, COARSE, COARSE]),
  });
  return output.data;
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

/** Share of a tile's area, with its context, that is hole. */
function holeShare(mask, width, height, [cx0, cy0, cx1, cy1]) {
  const rx0 = Math.max(0, cx0 - PAD);
  const ry0 = Math.max(0, cy0 - PAD);
  const rx1 = Math.min(width, cx1 + PAD);
  const ry1 = Math.min(height, cy1 + PAD);
  let holes = 0;
  for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) holes += mask[y * width + x];
  return holes / ((rx1 - rx0) * (ry1 - ry0));
}

/**
 * Paints the hole with the colours around it, spread inwards a ring at a
 * time. MI-GAN's pipeline blends what is under the hole into its fill, so
 * the erased object would otherwise show through or grow back.
 */
function smear(image, holes, w, h) {
  const n = w * h;
  const known = holes.slice();
  let ring = [];
  const isEdge = (p) => {
    const x = p % w;
    return (x > 0 && known[p - 1]) || (x < w - 1 && known[p + 1]) || (p >= w && known[p - w]) || (p < n - w && known[p + w]);
  };
  for (let p = 0; p < n; p++) if (!known[p] && isEdge(p)) ring.push(p);
  while (ring.length) {
    for (const p of ring) {
      const x = p % w;
      const sum = [0, 0, 0];
      let count = 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= n || !known[q]) continue;
        for (let c = 0; c < 3; c++) sum[c] += image[c * n + q];
        count++;
      }
      for (let c = 0; c < 3; c++) image[c * n + p] = Math.round(sum[c] / count);
    }
    for (const p of ring) known[p] = 255;
    const next = new Set();
    for (const p of ring) {
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && !known[q]) next.add(q);
    }
    ring = [...next];
  }
}

/** Depth of each ring MI-GAN fills a wide hole by, from its edge inwards, at COARSE px. */
const RING = 24;

/**
 * MI-GAN grows new objects in a wide hole, but fills a narrow one well: the
 * hole is filled a ring at a time from its edge, each ring kept from a run
 * that sees the rings before it as picture.
 */
async function peelMigan(image, holes, w, h) {
  const n = w * h;
  for (;;) {
    // Hole pixels within RING steps of the picture.
    const ring = new Uint8Array(n);
    let edge = [];
    for (let p = 0; p < n; p++) {
      if (holes[p]) continue;
      const x = p % w;
      if ((x > 0 && holes[p - 1]) || (x < w - 1 && holes[p + 1]) || (p >= w && holes[p - w]) || (p < n - w && holes[p + w])) {
        ring[p] = 1;
        edge.push(p);
      }
    }
    if (!edge.length) return image;
    for (let d = 1; d < RING && edge.length; d++) {
      const next = [];
      for (const p of edge) {
        const x = p % w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
          if (q >= 0 && q < n && !holes[q] && !ring[q]) {
            ring[q] = 1;
            next.push(q);
          }
        }
      }
      edge = next;
    }
    smear(image, holes, w, h);
    const out = await runMigan(image, holes, w, h);
    for (let p = 0; p < n; p++) {
      if (!ring[p]) continue;
      for (let c = 0; c < 3; c++) image[c * n + p] = out[c * n + p];
      holes[p] = 255;
    }
  }
}

/**
 * Fills the hole in one go: the box and as much around it, shrunk to COARSE
 * px (squashed to a square for LaMa), then scaled back up into the hole.
 */
async function fillCoarse(lama, rgba, mask, width, height, [x0, y0, x1, y1]) {
  const margin = Math.round(Math.max(x1 - x0, y1 - y0) / 2);
  const cx0 = Math.max(0, x0 - margin);
  const cy0 = Math.max(0, y0 - margin);
  const cw = Math.min(width, x1 + 1 + margin) - cx0;
  const ch = Math.min(height, y1 + 1 + margin) - cy0;
  const scale = Math.min(1, COARSE / Math.max(cw, ch));
  const sw = lama ? COARSE : Math.max(1, Math.round(cw * scale));
  const sh = lama ? COARSE : Math.max(1, Math.round(ch * scale));
  const n = sw * sh;
  // Each small pixel is the mean of the pixels it covers, and hole if any of them is.
  const sums = new Float32Array(3 * n);
  const counts = new Uint32Array(n);
  const holes = new Uint8Array(n).fill(255);
  for (let y = 0; y < ch; y++) {
    const row = Math.min(sh - 1, Math.floor((y * sh) / ch)) * sw;
    for (let x = 0; x < cw; x++) {
      const p = row + Math.min(sw - 1, Math.floor((x * sw) / cw));
      const src = (cy0 + y) * width + cx0 + x;
      sums[p] += rgba[src * 4];
      sums[n + p] += rgba[src * 4 + 1];
      sums[2 * n + p] += rgba[src * 4 + 2];
      counts[p]++;
      if (mask[src]) holes[p] = 0;
    }
  }
  const image = new Uint8Array(3 * n);
  for (let p = 0; p < n; p++) for (let c = 0; c < 3; c++) image[c * n + p] = Math.round(sums[c * n + p] / counts[p]);
  let out = null;
  if (lama) {
    try {
      out = await runLama(image, holes);
    } catch (error) {
      console.warn('LaMa failed, using MI-GAN', error);
    }
  }
  out ??= await peelMigan(image, holes, sw, sh);
  for (let y = 0; y < ch; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / ch - 0.5));
    const ya = Math.floor(fy);
    const yb = Math.min(sh - 1, ya + 1);
    const wy = fy - ya;
    for (let x = 0; x < cw; x++) {
      const src = (cy0 + y) * width + cx0 + x;
      if (!mask[src]) continue;
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / cw - 0.5));
      const xa = Math.floor(fx);
      const xb = Math.min(sw - 1, xa + 1);
      const wx = fx - xa;
      for (let c = 0; c < 3; c++) {
        const o = c * n;
        const top = out[o + ya * sw + xa] * (1 - wx) + out[o + ya * sw + xb] * wx;
        const bottom = out[o + yb * sw + xa] * (1 - wx) + out[o + yb * sw + xb] * wx;
        rgba[src * 4 + c] = top * (1 - wy) + bottom * wy;
      }
    }
  }
}

async function inpaint(id, width, height, rgba, rawMask, lowMemory) {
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

  const tiles = tilesOver(mask, width, box, x0, y0);
  if (tiles.length > 1 && tiles.some((tile) => holeShare(mask, width, height, tile) > MAX_HOLE_SHARE)) {
    self.postMessage({ type: 'progress', id, done: 0, total: 1 });
    await fillCoarse(!lowMemory, rgba, mask, width, height, box);
    self.postMessage({ type: 'progress', id, done: 1, total: 1 });
    return rgba;
  }

  const session = await getSession();
  const passes = [{ mask, tiles }];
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
  const { id, width, height, rgba, mask, lowMemory, threads } = data;
  // Only read when the first session is made; several workers share the cores.
  if (threads && !sessions.size) ort.env.wasm.numThreads = threads;
  try {
    const result = await inpaint(id, width, height, rgba, mask, lowMemory);
    self.postMessage({ type: 'result', id, rgba: result }, [result.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
});
