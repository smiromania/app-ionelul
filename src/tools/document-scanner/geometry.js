/**
 * Finding the page in a photo and flattening it.
 *
 * Quads are always [topLeft, topRight, bottomRight, bottomLeft] as {x, y} in
 * normalized 0-1 image coordinates, so the same quad works on the preview and
 * the full-resolution image.
 */

/** Longest side the detector works at: plenty for finding four corners. */
const DETECT_SIZE = 420;
/** A detected page smaller than this share of the photo is treated as a miss. */
const MIN_PAGE_AREA = 0.12;
/** Hull points kept for the max-area quad search (O(n^3)). */
const MAX_HULL_POINTS = 160;

export const FULL_QUAD = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** Fallback when detection fails: a slightly inset rectangle to drag from. */
export const DEFAULT_QUAD = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function cross(o, a, b) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain. */
function convexHull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** The four hull points enclosing the largest area. */
function largestQuad(hull) {
  const n = hull.length;
  const tri = (a, b, c) => Math.abs(cross(hull[a], hull[b], hull[c]));
  let best = null;
  let bestArea = 0;
  for (let i = 0; i < n; i++) {
    for (let k = i + 2; k < n; k++) {
      let j = -1;
      let jArea = 0;
      for (let m = i + 1; m < k; m++) {
        const area = tri(i, m, k);
        if (area > jArea) [j, jArea] = [m, area];
      }
      let l = -1;
      let lArea = 0;
      for (let m = k + 1; m < n + i; m++) {
        const area = tri(k, m % n, i);
        if (area > lArea) [l, lArea] = [m % n, area];
      }
      if (j >= 0 && l >= 0 && jArea + lArea > bestArea) {
        bestArea = jArea + lArea;
        best = [hull[i], hull[j], hull[k], hull[l]];
      }
    }
  }
  return best;
}

/** Puts any four points in [TL, TR, BR, BL] order (screen coordinates). */
export function orderQuad(points) {
  const cx = points.reduce((sum, p) => sum + p.x, 0) / 4;
  const cy = points.reduce((sum, p) => sum + p.y, 0) / 4;
  const byAngle = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
  let start = 0;
  for (let i = 1; i < 4; i++) {
    if (byAngle[i].x + byAngle[i].y < byAngle[start].x + byAngle[start].y) start = i;
  }
  return [0, 1, 2, 3].map((i) => byAngle[(start + i) % 4]);
}

/** Otsu's method: the threshold that best separates two brightness classes. */
function otsu(gray) {
  const histogram = new Uint32Array(256);
  for (const v of gray) histogram[v]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let threshold = 128;
  for (let i = 0; i < 256; i++) {
    weightB += histogram[i];
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += i * histogram[i];
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const between = weightB * weightF * (meanB - meanF) ** 2;
    if (between > best) [best, threshold] = [between, i];
  }
  return threshold;
}

function boxBlur(gray, width, height, radius) {
  const tmp = new Uint8ClampedArray(gray.length);
  const out = new Uint8ClampedArray(gray.length);
  const span = 2 * radius + 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        acc += gray[y * width + Math.min(width - 1, Math.max(0, x + k))];
      }
      tmp[y * width + x] = acc / span;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        acc += tmp[Math.min(height - 1, Math.max(0, y + k)) * width + x];
      }
      out[y * width + x] = acc / span;
    }
  }
  return out;
}

/** Labels the largest 4-connected region of `mask`; returns its row extents. */
function largestRegion(mask, width, height) {
  const labels = new Int32Array(mask.length);
  const stack = new Int32Array(mask.length);
  let bestLabel = 0;
  let bestSize = 0;
  let label = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    label++;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    while (top) {
      const i = stack[--top];
      size++;
      const x = i % width;
      const neighbours = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
      for (const n of neighbours) {
        if (n >= 0 && n < mask.length && mask[n] && !labels[n]) {
          labels[n] = label;
          stack[top++] = n;
        }
      }
    }
    if (size > bestSize) [bestSize, bestLabel] = [size, label];
  }
  if (!bestLabel) return null;

  // Each row's leftmost and rightmost pixel is enough to build the hull.
  const points = [];
  for (let y = 0; y < height; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (labels[y * width + x] === bestLabel) {
        if (left < 0) left = x;
        right = x;
      }
    }
    if (left >= 0) points.push({ x: left, y }, { x: right + 1, y });
  }
  return { points, size: bestSize };
}

/**
 * Finds the page as the largest bright region, then fits the quad of
 * maximum area to its outline. Works for a light page on a darker surface,
 * which is how most documents are photographed; returns null otherwise so
 * the caller can fall back to manual corners.
 *
 * @param {HTMLCanvasElement} source
 * @returns {Array<{x: number, y: number}> | null} normalized quad
 */
export function detectDocument(source) {
  const scale = Math.min(1, DETECT_SIZE / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  let gray = new Uint8ClampedArray(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  gray = boxBlur(gray, width, height, 2);

  const threshold = otsu(gray);
  const mask = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) mask[i] = gray[i] > threshold ? 1 : 0;

  const region = largestRegion(mask, width, height);
  if (!region || region.size < MIN_PAGE_AREA * width * height) return null;

  let hull = convexHull(region.points);
  if (hull.length > MAX_HULL_POINTS) {
    const step = hull.length / MAX_HULL_POINTS;
    hull = Array.from({ length: MAX_HULL_POINTS }, (_, i) => hull[Math.floor(i * step)]);
  }
  if (hull.length < 4) return null;

  const quad = largestQuad(hull);
  if (!quad || polygonArea(quad) < MIN_PAGE_AREA * width * height) return null;

  return orderQuad(quad).map((p) => ({
    x: Math.min(1, Math.max(0, p.x / width)),
    y: Math.min(1, Math.max(0, p.y / height)),
  }));
}

/** Pixel size of the flattened page, from the quad's edge lengths. */
export function measureQuad(quad, width, height) {
  const px = quad.map((p) => ({ x: p.x * width, y: p.y * height }));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  return {
    width: Math.max(dist(px[0], px[1]), dist(px[3], px[2])),
    height: Math.max(dist(px[0], px[3]), dist(px[1], px[2])),
  };
}

/**
 * Coefficients mapping output (u, v) to source (x, y):
 *   x = (a u + b v + c) / (g u + h v + 1),  y = (d u + e v + f) / (g u + h v + 1)
 * solved from the four corner correspondences by Gaussian elimination.
 */
function homography(from, to) {
  const rows = [];
  const rhs = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = from[i];
    const { x, y } = to[i];
    rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    rhs.push(x);
    rows.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    rhs.push(y);
  }
  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c < n; c++) rows[r][c] -= factor * rows[col][c];
      rhs[r] -= factor * rhs[col];
    }
  }
  return rhs.map((value, i) => value / rows[i][i]);
}

/**
 * Flattens the quad of `source` into an outWidth x outHeight canvas, then
 * applies a quarter-turn rotation (0-3).
 */
export function warpQuad(source, quad, outWidth, outHeight, quarterTurns = 0) {
  const sw = source.width;
  const sh = source.height;
  const srcCtx = source.getContext('2d', { willReadFrequently: true });
  const src = srcCtx.getImageData(0, 0, sw, sh).data;

  const corners = quad.map((p) => ({ x: p.x * (sw - 1), y: p.y * (sh - 1) }));
  const [a, b, c, d, e, f, g, h] = homography(
    [
      { x: 0, y: 0 },
      { x: outWidth - 1, y: 0 },
      { x: outWidth - 1, y: outHeight - 1 },
      { x: 0, y: outHeight - 1 },
    ],
    corners,
  );

  const out = new ImageData(outWidth, outHeight);
  const dst = out.data;
  for (let v = 0; v < outHeight; v++) {
    for (let u = 0; u < outWidth; u++) {
      const w = g * u + h * v + 1;
      let x = (a * u + b * v + c) / w;
      let y = (d * u + e * v + f) / w;
      x = Math.min(sw - 1, Math.max(0, x));
      y = Math.min(sh - 1, Math.max(0, y));
      const x0 = x | 0;
      const y0 = y | 0;
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = (v * outWidth + u) * 4;
      for (let k = 0; k < 3; k++) {
        const top = src[i00 + k] + (src[i10 + k] - src[i00 + k]) * fx;
        const bottom = src[i01 + k] + (src[i11 + k] - src[i01 + k]) * fx;
        dst[o + k] = top + (bottom - top) * fy;
      }
      dst[o + 3] = 255;
    }
  }

  const flat = document.createElement('canvas');
  flat.width = outWidth;
  flat.height = outHeight;
  flat.getContext('2d').putImageData(out, 0, 0);
  return rotateQuarter(flat, quarterTurns);
}

/** Rotates a canvas clockwise by 90° steps. */
export function rotateQuarter(canvas, turns) {
  const t = ((turns % 4) + 4) % 4;
  if (t === 0) return canvas;
  const out = document.createElement('canvas');
  out.width = t % 2 ? canvas.height : canvas.width;
  out.height = t % 2 ? canvas.width : canvas.height;
  const ctx = out.getContext('2d');
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((t * Math.PI) / 2);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}
