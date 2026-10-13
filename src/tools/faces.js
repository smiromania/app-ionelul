/**
 * Face detection and landmarks with MediaPipe Tasks Vision (Apache-2.0).
 * The WASM runtime is copied to public/mediapipe/ and the models live in
 * public/models/face/, so nothing is fetched from Google at run time.
 */
import { FaceDetector, FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

let fileset = null;
let detector = null;
let landmarker = null;

export const vision = () => (fileset ??= FilesetResolver.forVisionTasks('/mediapipe/wasm'));

/** The detector sees 192 px squares: below this a tile is not worth scanning. */
const MIN_TILE = 160;
/** Finds only seen in a zoomed-in tile must be surer than this: tiles invite false hits. */
const TILE_CONFIDENCE = 0.6;
/** A zoomed-in look must find a face at least this sure to keep a doubtful find. */
const CONFIRM_CONFIDENCE = 0.3;

/**
 * Every face in the image, near or far. The model shrinks whatever it gets
 * to 192 px, so small faces (a group photo, a screenshot with a picture in
 * it) vanish when the whole image is scanned at once. It is also scanned in
 * overlapping square tiles at a few zoom levels, and overlapping finds are
 * merged.
 * @param {HTMLCanvasElement} image
 * @returns {Promise<Array<{ x, y, w, h, score }>>} boxes in fractions of the image
 */
export async function detectFaces(image, minConfidence = 0.4) {
  detector ??= FaceDetector.createFromOptions(await vision(), {
    baseOptions: { modelAssetPath: '/models/face/blaze_face_full_range.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.2,
  });
  const model = await detector;
  const W = image.width;
  const H = image.height;
  const found = [];
  const collect = (result, x, y, scale, floor) => {
    for (const d of result.detections) {
      const score = d.categories[0]?.score ?? 0;
      if (score < floor) continue;
      found.push({
        x0: x + d.boundingBox.originX * scale,
        y0: y + d.boundingBox.originY * scale,
        x1: x + (d.boundingBox.originX + d.boundingBox.width) * scale,
        y1: y + (d.boundingBox.originY + d.boundingBox.height) * scale,
        score,
      });
    }
  };
  collect(model.detect(image), 0, 0, 1, minConfidence);

  const tile = document.createElement('canvas');
  const ctx = tile.getContext('2d');
  const shortest = Math.min(W, H);
  const smallest = Math.max(MIN_TILE, shortest / 3);
  for (let size = shortest; size >= smallest; size /= 2) {
    const side = Math.round(size);
    // Tiles of the full-image size only help when the image is far from square.
    if (side === shortest && Math.max(W, H) < shortest * 1.3) continue;
    // The model works at 192 px: a bigger tile would only be shrunk again.
    const out = Math.min(side, 192);
    tile.width = out;
    tile.height = out;
    // A third of overlap: any face up to a third of a tile is whole in one of them.
    const step = (side * 2) / 3;
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) {
        const tx = Math.min(x, W - side);
        const ty = Math.min(y, H - side);
        ctx.drawImage(image, tx, ty, side, side, 0, 0, out, out);
        collect(model.detect(tile), tx, ty, side / out, Math.max(minConfidence, TILE_CONFIDENCE));
        if (x + side >= W) break;
      }
      if (y + side >= H) break;
    }
  }

  // Doubtful finds get a closer look on their own; most turn out to be
  // shirts, leaves or hands and are dropped.
  const kept = [];
  for (const box of merge(found)) {
    if (box.score >= TILE_CONFIDENCE) {
      kept.push(box);
      continue;
    }
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    const side = Math.max(w, h) * 2.5;
    const cx = (box.x0 + box.x1) / 2 - side / 2;
    const cy = (box.y0 + box.y1) / 2 - side / 2;
    tile.width = 192;
    tile.height = 192;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 192, 192);
    ctx.drawImage(image, cx, cy, side, side, 0, 0, 192, 192);
    const before = found.length;
    collect(model.detect(tile), cx, cy, side / 192, CONFIRM_CONFIDENCE);
    const confirmed = found.slice(before).find((f) => overlap(f, box) > 0.3);
    if (confirmed) kept.push({ ...box, score: Math.max(box.score, confirmed.score) });
  }

  return merge(kept).map((b) => ({ x: b.x0 / W, y: b.y0 / H, w: (b.x1 - b.x0) / W, h: (b.y1 - b.y0) / H, score: b.score }));
}

/** Keeps the surest of boxes that overlap (one face seen in several tiles). */
function merge(boxes) {
  const kept = [];
  for (const box of boxes.sort((a, b) => b.score - a.score)) {
    if (!kept.some((k) => overlap(k, box) > 0.4)) kept.push(box);
  }
  return kept;
}

/** Shared area of two boxes, as a share of the smaller one. */
function overlap(a, b) {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const area = (box) => (box.x1 - box.x0) * (box.y1 - box.y0);
  return (ix * iy) / Math.min(area(a), area(b));
}

/**
 * Key points of the most prominent face, in pixels of `image`:
 * chin, the two eye centres, forehead top and the face's left/right edges.
 */
export async function faceLandmarks(image) {
  landmarker ??= FaceLandmarker.createFromOptions(await vision(), {
    baseOptions: { modelAssetPath: '/models/face/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 1,
  });
  const result = (await landmarker).detect(image);
  const points = result.faceLandmarks?.[0];
  if (!points) return null;
  const px = (i) => ({ x: points[i].x * image.width, y: points[i].y * image.height });
  // Indices from the MediaPipe face mesh: 152 chin, 10 forehead top,
  // 468/473 iris centres, 234/454 the face's outer edges.
  const leftEye = px(468);
  const rightEye = px(473);
  return {
    chin: px(152),
    forehead: px(10),
    eyes: { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 },
    // In image order (left of the picture first), for the head's tilt.
    eyesLeft: leftEye.x <= rightEye.x ? leftEye : rightEye,
    eyesRight: leftEye.x <= rightEye.x ? rightEye : leftEye,
    left: px(234),
    right: px(454),
  };
}
