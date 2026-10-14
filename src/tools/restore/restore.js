/**
 * Old-photo restoration on the main thread: finding scratches and dust,
 * lining faces up for GFPGAN and putting them back, and the worker that runs
 * the models (see worker.js). Imported dynamically by the pages.
 */

/** Promise wrapper around the restoration worker. */
export function createRestorer({ onDownload, onBackend } = {}) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;
  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'backend') onBackend?.(data.backend);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data.rgba);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });
  const call = (message, transfer) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...message, id }, transfer);
    });
  };
  return {
    /** Colours `canvas` in place; the model sees a `size` px square copy. */
    async colorize(canvas, size) {
      const small = document.createElement('canvas');
      small.width = size;
      small.height = size;
      const sctx = small.getContext('2d');
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(canvas, 0, 0, size, size);
      const smallPixels = sctx.getImageData(0, 0, size, size).data;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const { width, height } = canvas;
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const out = await call({ type: 'colorize', size, small: smallPixels, width, height, rgba }, [smallPixels.buffer, rgba.buffer]);
      ctx.putImageData(new ImageData(out, width, height), 0, 0);
    },
    /** One aligned 512 px face (RGBA) through GFPGAN. */
    face: (rgba) => call({ type: 'face', rgba }, [rgba.buffer]),
    terminate() {
      worker.terminate();
      for (const request of pending.values()) request.reject(new Error('cancelled'));
      pending.clear();
    },
  };
}

/** True when the photo has (almost) no colour: black and white, sepia or faded. */
export function looksMonochrome(canvas) {
  const probe = document.createElement('canvas');
  probe.width = 64;
  probe.height = 64;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  let spread = 0;
  for (let i = 0; i < data.length; i += 4) spread += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
  // Sepia tints every pixel about equally; real colour photos average far more.
  return spread / (data.length / 4) < 28;
}

// --- Scratches and dust -------------------------------------------------------

/** Min or max over a window of 2r+1 along rows or columns (van Herk/Gil-Werman, cost independent of r). */
function pass(src, width, height, r, max, rows) {
  const lines = rows ? height : width;
  const length = rows ? width : height;
  const step = rows ? 1 : width;
  const span = 2 * r + 1;
  const padded = length + 2 * r;
  const identity = max ? 0 : 255;
  const op = max ? Math.max : Math.min;
  const g = new Uint8Array(padded);
  const h = new Uint8Array(padded);
  const line = new Uint8Array(padded);
  const out = new Uint8Array(src.length);
  for (let l = 0; l < lines; l++) {
    const start = rows ? l * width : l;
    line.fill(identity);
    for (let i = 0; i < length; i++) line[i + r] = src[start + i * step];
    for (let i = 0; i < padded; i++) g[i] = i % span === 0 ? line[i] : op(g[i - 1], line[i]);
    for (let i = padded - 1; i >= 0; i--) h[i] = i === padded - 1 || (i + 1) % span === 0 ? line[i] : op(h[i + 1], line[i]);
    for (let i = 0; i < length; i++) out[start + i * step] = op(h[i], g[i + 2 * r]);
  }
  return out;
}
const filter = (src, width, height, r, max) => pass(pass(src, width, height, r, max, true), width, height, r, max, false);

/**
 * Scratches, cracks and dust: thin marks much lighter or darker than what
 * surrounds them (a morphological top-hat: the picture minus its opening, and
 * its closing minus the picture). `strength` 0-100 lowers the contrast a mark
 * needs. In faces (key points from findFaces) only marks that cross into
 * them are kept: eyes, brows and lips look just like such marks.
 * Returns a 0/1 mask, slightly grown to cover the marks' soft edges.
 */
export function findScratches(canvas, strength, faces = []) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height);
  const luma = new Uint8Array(width * height);
  for (let p = 0; p < luma.length; p++) luma[p] = (data[p * 4] * 77 + data[p * 4 + 1] * 150 + data[p * 4 + 2] * 29) >> 8;
  // Marks up to about 1/250 of the photo wide: thin lines and specks, not features.
  const r = Math.max(2, Math.round(Math.min(width, height) / 500));
  const opened = filter(filter(luma, width, height, r, false), width, height, r, true);
  const closed = filter(filter(luma, width, height, r, true), width, height, r, false);
  const threshold = 80 - strength * 0.7;
  const mask = new Uint8Array(luma.length);
  for (let p = 0; p < luma.length; p++) if (luma[p] - opened[p] > threshold || closed[p] - luma[p] > threshold) mask[p] = 255;
  const grown = filter(mask, width, height, r, true);
  for (let p = 0; p < grown.length; p++) grown[p] = grown[p] ? 1 : 0;
  // In a face, only marks that run in from outside it (scratches across the
  // face) are kept; marks wholly inside it are its eyes, brows and lips.
  const boxes = faces.map((points) => {
    const [[x0, y0], [x1, y1]] = points;
    const half = Math.hypot(x1 - x0, y1 - y0) * 1.8;
    const cx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
    const cy = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    return [Math.max(0, Math.floor(cx - half)), Math.max(0, Math.floor(cy - half)), Math.min(width, Math.ceil(cx + half)), Math.min(height, Math.ceil(cy + half))];
  });
  const seen = new Uint8Array(grown.length);
  const stack = [];
  for (const [bx0, by0, bx1, by1] of boxes) {
    for (let y = by0; y < by1; y++) {
      for (let x = bx0; x < bx1; x++) {
        const start = y * width + x;
        if (!grown[start] || seen[start]) continue;
        // One connected mark: does it leave the face's box?
        const pixels = [];
        let outside = false;
        stack.push(start);
        seen[start] = 1;
        while (stack.length) {
          const p = stack.pop();
          pixels.push(p);
          const px = p % width;
          const py = (p - px) / width;
          if (px < bx0 || px >= bx1 || py < by0 || py >= by1) outside = true;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = px + dx;
              const ny = py + dy;
              if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
              const q = ny * width + nx;
              if (grown[q] && !seen[q]) {
                seen[q] = 1;
                stack.push(q);
              }
            }
          }
        }
        if (!outside) for (const p of pixels) grown[p] = 0;
      }
    }
  }
  // A scratch through an eye or the mouth joins up with it: those stay as they are
  // (the face step redraws them), only the rest of the scratch is filled.
  for (const [eyeL, eyeR, , mouthL, mouthR] of faces) {
    const d = Math.hypot(eyeR[0] - eyeL[0], eyeR[1] - eyeL[1]);
    const features = [
      [eyeL[0], eyeL[1] - d * 0.12, d * 0.36, d * 0.34],
      [eyeR[0], eyeR[1] - d * 0.12, d * 0.36, d * 0.34],
      [(mouthL[0] + mouthR[0]) / 2, (mouthL[1] + mouthR[1]) / 2, Math.hypot(mouthR[0] - mouthL[0], mouthR[1] - mouthL[1]) * 0.7, d * 0.24],
    ];
    for (const [cx, cy, rx, ry] of features) {
      for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(height, Math.ceil(cy + ry)); y++) {
        for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(width, Math.ceil(cx + rx)); x++) {
          if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) grown[y * width + x] = 0;
        }
      }
    }
  }
  return grown;
}

// --- Faces ----------------------------------------------------------------------

/** GFPGAN's 512 px face template ("ffhq_512"): eyes, nose tip, mouth corners, left to right in the image. */
const TEMPLATE = [
  [0.37691676, 0.46864664],
  [0.62285697, 0.46912813],
  [0.50123859, 0.61331904],
  [0.39308822, 0.725411],
  [0.61150205, 0.72490465],
].map(([x, y]) => [x * 512, y * 512]);

/** Rotation, scale and shift that best map `from` onto `to` (least squares, 2D Umeyama). */
function similarity(from, to) {
  const n = from.length;
  const mean = (points, i) => points.reduce((sum, p) => sum + p[i], 0) / n;
  const [fx, fy, tx, ty] = [mean(from, 0), mean(from, 1), mean(to, 0), mean(to, 1)];
  let a = 0;
  let b = 0;
  let norm = 0;
  for (let i = 0; i < n; i++) {
    const px = from[i][0] - fx;
    const py = from[i][1] - fy;
    const qx = to[i][0] - tx;
    const qy = to[i][1] - ty;
    a += px * qx + py * qy;
    b += px * qy - py * qx;
    norm += px * px + py * py;
  }
  const c = a / norm;
  const s = b / norm;
  return new DOMMatrix([c, s, -s, c, tx - (c * fx - s * fy), ty - (s * fx + c * fy)]);
}

let landmarker = null;
async function getLandmarker() {
  landmarker ??= (async () => {
    const [{ FaceLandmarker }, { vision }] = await Promise.all([import('@mediapipe/tasks-vision'), import('../faces')]);
    return FaceLandmarker.createFromOptions(await vision(), {
      baseOptions: { modelAssetPath: '/models/face/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 1,
    });
  })().catch((error) => {
    landmarker = null;
    throw error;
  });
  return landmarker;
}

/** Faces narrower than this (eye to eye, px) carry too little to restore. */
const MIN_EYES = 12;

/**
 * The five key points of every face in `canvas`, in its pixels. Faces are
 * found with the tiled detector (small and far faces too), then each one is
 * looked at closely for its landmarks.
 */
export async function findFaces(canvas) {
  const { detectFaces } = await import('../faces');
  const boxes = await detectFaces(canvas, 0.5);
  const model = await getLandmarker();
  const crop = document.createElement('canvas');
  const faces = [];
  for (const box of boxes) {
    const w = box.w * canvas.width;
    const h = box.h * canvas.height;
    const side = Math.max(w, h) * 2;
    const x0 = box.x * canvas.width + w / 2 - side / 2;
    const y0 = box.y * canvas.height + h / 2 - side / 2;
    const size = Math.min(512, Math.max(192, Math.round(side)));
    crop.width = size;
    crop.height = size;
    const ctx = crop.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(canvas, x0, y0, side, side, 0, 0, size, size);
    const points = model.detect(crop).faceLandmarks?.[0];
    if (!points) continue;
    const at = (i) => [x0 + points[i].x * side, y0 + points[i].y * side];
    // 468/473 iris centres, 1 nose tip, 61/291 mouth corners; left to right in the image.
    const eyes = [at(468), at(473)].sort((p, q) => p[0] - q[0]);
    const mouth = [at(61), at(291)].sort((p, q) => p[0] - q[0]);
    if (Math.hypot(eyes[1][0] - eyes[0][0], eyes[1][1] - eyes[0][1]) < MIN_EYES) continue;
    faces.push([eyes[0], eyes[1], at(1), mouth[0], mouth[1]]);
  }
  return faces;
}

let feather = null;
/** Where a restored face replaces the original: the face square with soft edges. */
function pasteMask() {
  if (feather) return feather;
  feather = document.createElement('canvas');
  feather.width = 512;
  feather.height = 512;
  const ctx = feather.getContext('2d');
  ctx.filter = 'blur(28px)';
  ctx.fillStyle = '#fff';
  ctx.fillRect(56, 56, 400, 420);
  return feather;
}

/**
 * Every face in `canvas` redrawn by GFPGAN, in place. `amount` (0-100) blends
 * the restored face with the original one.
 */
export async function restoreFaces(canvas, restorer, { amount = 100, faces, onFace } = {}) {
  const found = faces ?? (await findFaces(canvas));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const aligned = document.createElement('canvas');
  aligned.width = 512;
  aligned.height = 512;
  const actx = aligned.getContext('2d', { willReadFrequently: true });
  const restored = document.createElement('canvas');
  restored.width = 512;
  restored.height = 512;
  const rctx = restored.getContext('2d');
  for (let i = 0; i < found.length; i++) {
    onFace?.(i, found.length);
    const matrix = similarity(found[i], TEMPLATE);
    actx.setTransform(1, 0, 0, 1, 0, 0);
    actx.clearRect(0, 0, 512, 512);
    actx.imageSmoothingQuality = 'high';
    actx.setTransform(matrix);
    actx.drawImage(canvas, 0, 0);
    const rgba = await restorer.face(actx.getImageData(0, 0, 512, 512).data);
    rctx.globalCompositeOperation = 'source-over';
    rctx.putImageData(new ImageData(rgba, 512, 512), 0, 0);
    rctx.globalCompositeOperation = 'destination-in';
    rctx.drawImage(pasteMask(), 0, 0);
    ctx.save();
    ctx.globalAlpha = amount / 100;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(matrix.inverse());
    ctx.drawImage(restored, 0, 0);
    ctx.restore();
  }
  onFace?.(found.length, found.length);
  return found.length;
}
