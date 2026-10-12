/**
 * Number plate detection in a Web Worker: YOLOS-small fine-tuned on plates
 * (nickmuchi/yolos-small-finetuned-license-plate-detection, ONNX by
 * onnx-community), 8-bit, on ONNX Runtime's WASM backend.
 *
 * The model sees images at low resolution, so distant plates are small to
 * it. The whole image is scanned, then four overlapping crops (60% of each
 * side) for small plates; overlapping finds are merged.
 *
 * Messages in:  { type: 'detect', id, bitmap: ImageBitmap }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'result', id, boxes: [{ x, y, w, h, score }] }  fractions of the image
 *               { type: 'error', id, message }
 */
import { RawImage, env, pipeline } from '@huggingface/transformers';

const MODEL = 'onnx-community/yolos-small-finetuned-license-plate-detection-ONNX';
/** Lower finds tail lights and signs; a missed plate is worse than an extra box, but not by much. */
const THRESHOLD = 0.8;
const CROP = 0.6;
/**
 * Plates are wide: about 4.7:1 in Europe, 2:1 in the US, still about 2:1 seen
 * at an angle, 1.7:1 for square rear plates. Near-square finds are lamps,
 * indicators and badges.
 */
const MIN_ASPECT = 1.3;

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

const files = new Map();
let detectorPromise = null;

function getDetector() {
  detectorPromise ??= pipeline('object-detection', MODEL, {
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
    detectorPromise = null;
    throw error;
  });
  return detectorPromise;
}

/** Merges boxes that overlap (the same plate seen in the full image and a crop). */
function merge(boxes) {
  const kept = [];
  for (const box of boxes.sort((a, b) => b.score - a.score)) {
    const same = kept.find((k) => {
      const ix = Math.max(0, Math.min(k.x1, box.x1) - Math.max(k.x0, box.x0));
      const iy = Math.max(0, Math.min(k.y1, box.y1) - Math.max(k.y0, box.y0));
      const inter = ix * iy;
      const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
      return inter > 0 && inter / Math.min(area(k), area(box)) > 0.5;
    });
    if (same) {
      same.x0 = Math.min(same.x0, box.x0);
      same.y0 = Math.min(same.y0, box.y0);
      same.x1 = Math.max(same.x1, box.x1);
      same.y1 = Math.max(same.y1, box.y1);
    } else {
      kept.push({ ...box });
    }
  }
  return kept;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'detect') return;
  const { id, bitmap } = data;
  try {
    const detector = await getDetector();
    const W = bitmap.width;
    const H = bitmap.height;
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const image = new RawImage(ctx.getImageData(0, 0, W, H).data, W, H, 4).rgb();

    const cw = Math.round(W * CROP);
    const ch = Math.round(H * CROP);
    const regions = [[0, 0, W, H]];
    for (const x of [0, W - cw]) for (const y of [0, H - ch]) regions.push([x, y, cw, ch]);

    const found = [];
    for (const [x, y, w, h] of regions) {
      const part = w === W && h === H ? image : await image.crop([x, y, x + w - 1, y + h - 1]);
      for (const hit of await detector(part, { threshold: THRESHOLD })) {
        // Checked before merging: two overlapping square boxes merge into a wider one.
        if (hit.box.xmax - hit.box.xmin < MIN_ASPECT * (hit.box.ymax - hit.box.ymin)) continue;
        found.push({ x0: hit.box.xmin + x, y0: hit.box.ymin + y, x1: hit.box.xmax + x, y1: hit.box.ymax + y, score: hit.score });
      }
    }
    const boxes = merge(found).map((b) => ({ x: b.x0 / W, y: b.y0 / H, w: (b.x1 - b.x0) / W, h: (b.y1 - b.y0) / H, score: b.score }));
    self.postMessage({ type: 'result', id, boxes });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
});
