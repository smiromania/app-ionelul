/**
 * Finding the page in a photo and flattening it.
 *
 * Quads are always [topLeft, topRight, bottomRight, bottomLeft] as {x, y} in
 * normalized 0-1 image coordinates, so the same quad works on the preview and
 * the full-resolution image.
 */

/** Longest side the detector works at: plenty for finding four corners. */
const DETECT_SIZE = 480;
/** Longest side used to snap the found sides onto the paper's edges. */
const REFINE_SIZE = 1000;
/** A detected page smaller than this share of the photo is treated as a miss. */
const MIN_PAGE_AREA = 0.12;
/** Hull points kept for the max-area quad search (O(n^3)). */
const MAX_HULL_POINTS = 160;
/** Strongest straight lines kept as possible page sides. */
const MAX_LINES = 22;
/** Below this edge support the best guess is worse than dragging by hand. */
const MIN_SCORE = 0.3;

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

/** Draws `source` at most `size` px on its longest side; returns RGBA and blurred luminance. */
function sample(source, size, blurRadius) {
  const scale = Math.min(1, size / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const gray = new Uint8ClampedArray(width * height);
  const chroma = new Uint8ClampedArray(width * height);
  for (let i = 0; i < gray.length; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    chroma[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  return {
    width,
    height,
    data,
    gray: boxBlur(gray, width, height, blurRadius),
    chroma: boxBlur(chroma, width, height, blurRadius),
  };
}

/** Sobel gradients of brightness, or of colourfulness where that changes more (cream paper on white). */
function gradients({ gray, chroma, width, height }) {
  const a = sobel(gray, width, height);
  const b = sobel(chroma, width, height);
  for (let i = 0; i < a.gx.length; i++) {
    if (b.gx[i] ** 2 + b.gy[i] ** 2 > a.gx[i] ** 2 + a.gy[i] ** 2) {
      a.gx[i] = b.gx[i];
      a.gy[i] = b.gy[i];
    }
  }
  return a;
}

function sobel(gray, width, height) {
  const gx = new Float32Array(gray.length);
  const gy = new Float32Array(gray.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const tl = gray[i - width - 1];
      const tr = gray[i - width + 1];
      const bl = gray[i + width - 1];
      const br = gray[i + width + 1];
      gx[i] = tr + 2 * gray[i + 1] + br - tl - 2 * gray[i - 1] - bl;
      gy[i] = bl + 2 * gray[i + width] + br - tl - 2 * gray[i - width] - tr;
    }
  }
  return { gx, gy };
}

/**
 * Canny edges: thin ridges of the gradient, kept where they are strong or
 * connected to something strong. Thresholds adapt to the photo's contrast.
 */
function cannyEdges(gx, gy, width, height) {
  const n = gx.length;
  const mag = new Float32Array(n);
  for (let i = 0; i < n; i++) mag[i] = Math.hypot(gx[i], gy[i]);

  const thin = new Float32Array(n);
  const values = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const m = mag[i];
      if (m < 8) continue;
      // Neighbour across the edge, by gradient direction quantized to 45°.
      const ax = Math.abs(gx[i]);
      const ay = Math.abs(gy[i]);
      let step;
      if (ay < ax * 0.4142) step = 1;
      else if (ax < ay * 0.4142) step = width;
      else step = gx[i] * gy[i] > 0 ? width + 1 : width - 1;
      if (m >= mag[i - step] && m > mag[i + step]) {
        thin[i] = m;
        values.push(m);
      }
    }
  }
  if (!values.length) return new Uint8Array(n);
  values.sort((a, b) => a - b);
  // Text is the strongest edge on most pages, so cap the bar: a pale page
  // on a pale table still has to make it through. Short noisy edges this
  // lets in never form the long straight runs a page side needs.
  const high = Math.min(32, Math.max(20, values[Math.floor(values.length * 0.5)]));
  const low = high * 0.45;

  const edges = new Uint8Array(n);
  const stack = new Int32Array(n);
  let top = 0;
  for (let i = 0; i < n; i++) {
    if (thin[i] >= high) {
      edges[i] = 1;
      stack[top++] = i;
    }
  }
  while (top) {
    const i = stack[--top];
    for (const d of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
      const j = i + d;
      if (j > 0 && j < n && !edges[j] && thin[j] >= low) {
        edges[j] = 1;
        stack[top++] = j;
      }
    }
  }
  return edges;
}

/**
 * Straight lines through the edge pixels (Hough transform), as
 * x cos(theta) + y sin(theta) = rho. Each pixel votes only near its own
 * gradient direction, which keeps text and texture from drowning the sides.
 */
function houghLines(edges, gx, gy, width, height) {
  const THETAS = 360;
  const SPREAD = 20;
  const cos = new Float32Array(THETAS);
  const sin = new Float32Array(THETAS);
  for (let t = 0; t < THETAS; t++) {
    cos[t] = Math.cos((t * Math.PI) / THETAS);
    sin[t] = Math.sin((t * Math.PI) / THETAS);
  }
  const rhoMax = Math.ceil(Math.hypot(width, height));
  const rhos = 2 * rhoMax + 1;
  const acc = new Uint16Array(THETAS * rhos);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!edges[i]) continue;
      let bin = (Math.atan2(gy[i], gx[i]) * THETAS) / Math.PI;
      bin = ((bin % THETAS) + THETAS) % THETAS;
      const centre = Math.round(bin);
      for (let k = -SPREAD; k <= SPREAD; k++) {
        const t = (((centre + k) % THETAS) + THETAS) % THETAS;
        const rho = Math.round(x * cos[t] + y * sin[t]) + rhoMax;
        acc[t * rhos + rho]++;
      }
    }
  }

  const minVotes = Math.max(12, Math.min(width, height) * 0.12);
  const peaks = [];
  for (let t = 0; t < THETAS; t++) {
    for (let r = 1; r < rhos - 1; r++) {
      const v = acc[t * rhos + r];
      if (v < minVotes) continue;
      let isPeak = true;
      for (let dt = -6; dt <= 6 && isPeak; dt++) {
        // theta wraps around with rho mirrored.
        let tt = t + dt;
        let rr = r;
        if (tt < 0 || tt >= THETAS) {
          tt = (tt + THETAS) % THETAS;
          rr = rhos - 1 - r;
        }
        for (let dr = -6; dr <= 6; dr++) {
          const r2 = rr + dr;
          if (r2 < 0 || r2 >= rhos || (dt === 0 && dr === 0)) continue;
          const w = acc[tt * rhos + r2];
          if (w > v || (w === v && (dt < 0 || (dt === 0 && dr < 0)))) {
            isPeak = false;
            break;
          }
        }
      }
      if (isPeak) peaks.push({ theta: (t * Math.PI) / THETAS, rho: r - rhoMax, votes: v });
    }
  }
  peaks.sort((a, b) => b.votes - a.votes);
  // Rows of text make strong lines too, but broken at every word gap: rank
  // by the longest unbroken stretch instead, which favours the paper's
  // sides. Keep both orientations, or a page of text crowds out its own
  // left and right edges.
  const field = { gx, gy, edges, width, height };
  const minRun = Math.min(width, height) * 0.15;
  const traced = peaks
    .slice(0, MAX_LINES * 4)
    .map((line) => traceLine(field, line))
    .filter((line) => line.run >= minRun)
    .sort((a, b) => b.run - a.run);
  const across = (line) => Math.abs(Math.cos(line.theta)) > Math.SQRT1_2;
  return [
    ...traced.filter(across).slice(0, MAX_LINES / 2),
    ...traced.filter((line) => !across(line)).slice(0, MAX_LINES / 2),
  ];
}

/** Edge pixels lying along a line, within `slack` px of it. */
function edgePointsAlong({ gx, gy, edges, width, height }, { theta, rho }, slack) {
  const nx = Math.cos(theta);
  const ny = Math.sin(theta);
  const span = Math.hypot(width, height);
  const points = [];
  for (let t = -span; t <= span; t++) {
    const px = rho * nx - t * ny;
    const py = rho * ny + t * nx;
    if (px < 1 || py < 1 || px > width - 2 || py > height - 2) continue;
    for (let s = -slack; s <= slack; s++) {
      const x = Math.round(px + s * nx);
      const y = Math.round(py + s * ny);
      const i = y * width + x;
      if (edges[i] && Math.abs(gx[i] * nx + gy[i] * ny) >= 0.8 * Math.hypot(gx[i], gy[i])) {
        points.push({ x, y, t });
        break;
      }
    }
  }
  return points;
}

/**
 * Re-fits a Hough line to the edge pixels near it (the accumulator is
 * coarse) and measures its longest stretch backed by edges, bridging gaps of
 * a few pixels.
 */
function traceLine(field, line) {
  const near = edgePointsAlong(field, line, 3);
  const fitted = fitLine(near, 10);
  const refined = fitted ?? line;
  let run = 0;
  let start = -Infinity;
  let last = -Infinity;
  for (const { t } of edgePointsAlong(field, refined, 2)) {
    if (t - last > 3) start = t;
    last = t;
    run = Math.max(run, last - start);
  }
  return { theta: refined.theta, rho: refined.rho, run };
}

/** Where two x cos(theta) + y sin(theta) = rho lines cross, or null if near parallel. */
function intersectLines(a, b) {
  const det = Math.cos(a.theta) * Math.sin(b.theta) - Math.sin(a.theta) * Math.cos(b.theta);
  if (Math.abs(det) < 1e-6) return null;
  return {
    x: (a.rho * Math.sin(b.theta) - b.rho * Math.sin(a.theta)) / det,
    y: (b.rho * Math.cos(a.theta) - a.rho * Math.cos(b.theta)) / det,
  };
}

/** Angle between two line directions, 0 to pi/2. */
function lineAngle(a, b) {
  const d = Math.abs(a.theta - b.theta) % Math.PI;
  return Math.min(d, Math.PI - d);
}

/** True for a convex quad (in order) whose corners are neither too sharp nor too flat. */
function plausibleQuad(quad) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[(i + 3) % 4];
    const b = quad[i];
    const c = quad[(i + 1) % 4];
    const turn = cross(a, b, c);
    if (!turn) return false;
    if (sign && Math.sign(turn) !== sign) return false;
    sign = Math.sign(turn);
    const v1x = a.x - b.x;
    const v1y = a.y - b.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const cosine = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y));
    // Interior angle between ~40° and ~140°.
    if (Math.abs(cosine) > 0.77) return false;
  }
  return true;
}

/**
 * How much of a side runs along a real edge: the share of points along it
 * with an edge running the same way, allowing a pixel or two of slack,
 * weighted by how different the two sides of it look (paper against table,
 * not a line of wood grain). Stretches outside the photo don't count.
 */
function sideSupport(field, a, b) {
  const { gx, gy, edges, gray, chroma, width, height } = field;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 4) return 0;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const samples = Math.max(12, Math.min(90, Math.round(len / 3)));
  const at = (x, y) => Math.round(y) * width + Math.round(x);
  let hits = 0;
  let total = 0;
  let grayDiff = 0;
  let chromaDiff = 0;
  for (let k = 0; k < samples; k++) {
    const t = 0.05 + (0.9 * k) / (samples - 1);
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    if (px < 5 || py < 5 || px > width - 6 || py > height - 6) continue;
    total++;
    for (let s = -2; s <= 2; s++) {
      const i = at(px + s * nx, py + s * ny);
      if (edges[i] && Math.abs(gx[i] * nx + gy[i] * ny) >= 0.8 * Math.hypot(gx[i], gy[i])) {
        hits++;
        break;
      }
    }
    const front = at(px + 4 * nx, py + 4 * ny);
    const back = at(px - 4 * nx, py - 4 * ny);
    grayDiff += gray[front] - gray[back];
    chromaDiff += chroma[front] - chroma[back];
  }
  // A side along the photo's border: the page runs off-frame there.
  if (total < samples * 0.25) return 0.2;
  const contrast = Math.max(Math.abs(grayDiff), Math.abs(chromaDiff)) / total;
  return (hits / total) * (0.4 + 0.6 * Math.min(1, contrast / 14));
}

/** Edge support of a quad's four sides, nudged towards bigger pages. */
function scoreQuad(field, quad) {
  if (!plausibleQuad(quad)) return 0;
  const area = polygonArea(quad) / (field.width * field.height);
  if (area < MIN_PAGE_AREA) return 0;
  const sides = quad.map((p, i) => sideSupport(field, p, quad[(i + 1) % 4]));
  const mean = sides.reduce((sum, v) => sum + v, 0) / 4;
  const min = Math.min(...sides);
  return (0.6 * mean + 0.4 * min) * (0.85 + 0.15 * Math.min(1, area));
}

/** Quads built from two pairs of roughly opposite lines. */
function quadsFromLines(lines, width, height) {
  const minGap = Math.min(width, height) * 0.25;
  const pairs = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i];
      const b = lines[j];
      if (lineAngle(a, b) > (35 * Math.PI) / 180) continue;
      // Distance between the lines through the photo's centre.
      const centre = { x: width / 2, y: height / 2 };
      const da = centre.x * Math.cos(a.theta) + centre.y * Math.sin(a.theta) - a.rho;
      const db = centre.x * Math.cos(b.theta) + centre.y * Math.sin(b.theta) - b.rho;
      const sameSide = Math.cos(a.theta - b.theta) > 0;
      const gap = Math.abs(sameSide ? da - db : da + db);
      if (gap >= minGap) pairs.push([a, b]);
    }
  }
  const margin = 0.08;
  const inside = (p) =>
    p &&
    p.x > -margin * width &&
    p.x < (1 + margin) * width &&
    p.y > -margin * height &&
    p.y < (1 + margin) * height;
  const quads = [];
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const [a1, a2] = pairs[i];
      const [b1, b2] = pairs[j];
      if (lineAngle(a1, b1) < (50 * Math.PI) / 180) continue;
      const corners = [intersectLines(a1, b1), intersectLines(b1, a2), intersectLines(a2, b2), intersectLines(b2, a1)];
      if (corners.every(inside)) quads.push(orderQuad(corners));
    }
  }
  return quads;
}

/** Largest-area quad around a mask's biggest region. */
function quadFromMask(mask, width, height) {
  const region = largestRegion(mask, width, height);
  if (!region || region.size < MIN_PAGE_AREA * width * height) return null;
  let hull = convexHull(region.points);
  if (hull.length > MAX_HULL_POINTS) {
    const step = hull.length / MAX_HULL_POINTS;
    hull = Array.from({ length: MAX_HULL_POINTS }, (_, i) => hull[Math.floor(i * step)]);
  }
  if (hull.length < 4) return null;
  const quad = largestQuad(hull);
  return quad ? orderQuad(quad) : null;
}

/**
 * Region-based guesses: the brightest blob (a light page on a darker
 * surface) and the blob that differs most from the photo's border colour
 * (any page on a fairly even surface, lighter or darker).
 */
function quadsFromRegions({ width, height, data, gray }) {
  const quads = [];
  const n = gray.length;

  const threshold = otsu(gray);
  const bright = new Uint8Array(n);
  for (let i = 0; i < n; i++) bright[i] = gray[i] > threshold ? 1 : 0;
  quads.push(quadFromMask(bright, width, height));

  const border = [[], [], []];
  for (let x = 0; x < width; x += 2) {
    for (const y of [1, height - 2]) {
      for (let c = 0; c < 3; c++) border[c].push(data[(y * width + x) * 4 + c]);
    }
  }
  for (let y = 0; y < height; y += 2) {
    for (const x of [1, width - 2]) {
      for (let c = 0; c < 3; c++) border[c].push(data[(y * width + x) * 4 + c]);
    }
  }
  const median = border.map((values) => values.sort((a, b) => a - b)[values.length >> 1]);
  const distance = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    distance[i] = Math.hypot(
      data[i * 4] - median[0],
      data[i * 4 + 1] - median[1],
      data[i * 4 + 2] - median[2],
    );
  }
  const smooth = boxBlur(distance, width, height, 2);
  const cut = Math.max(18, otsu(smooth));
  const differs = new Uint8Array(n);
  for (let i = 0; i < n; i++) differs[i] = smooth[i] > cut ? 1 : 0;
  quads.push(quadFromMask(differs, width, height));

  return quads.filter(Boolean);
}

/** Least-squares line through points, dropping outliers; null if too few agree. */
function fitLine(points, minPoints) {
  let pts = points;
  for (let round = 0; round < 3; round++) {
    if (pts.length < minPoints) return null;
    let mx = 0;
    let my = 0;
    for (const p of pts) {
      mx += p.x;
      my += p.y;
    }
    mx /= pts.length;
    my /= pts.length;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const p of pts) {
      sxx += (p.x - mx) ** 2;
      syy += (p.y - my) ** 2;
      sxy += (p.x - mx) * (p.y - my);
    }
    // Normal is the direction of least spread.
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI / 2;
    const line = { theta, rho: mx * Math.cos(theta) + my * Math.sin(theta) };
    const residual = (p) => Math.abs(p.x * Math.cos(theta) + p.y * Math.sin(theta) - line.rho);
    const kept = pts.filter((p) => residual(p) < (round === 0 ? 3 : 1.5));
    if (round === 2 || kept.length === pts.length) return kept.length >= minPoints ? line : null;
    pts = kept;
  }
  return null;
}

/**
 * Snaps each side onto the strongest parallel edge within a few pixels, at
 * a higher resolution, and rebuilds the corners from where the sides meet.
 * Folded or rounded corners and thumbs don't drag the corner with them.
 */
function refineQuad(source, quad) {
  const { width, height, gray, chroma } = sample(source, REFINE_SIZE, 1);
  // Only a thin band along each side is searched: Sobel on demand.
  const gradientAt = (i) => {
    let best = null;
    for (const c of [gray, chroma]) {
      const gx = c[i - width + 1] + 2 * c[i + 1] + c[i + width + 1] - c[i - width - 1] - 2 * c[i - 1] - c[i + width - 1];
      const gy = c[i + width - 1] + 2 * c[i + width] + c[i + width + 1] - c[i - width - 1] - 2 * c[i - width] - c[i - width + 1];
      if (!best || gx * gx + gy * gy > best.gx * best.gx + best.gy * best.gy) best = { gx, gy };
    }
    return best;
  };
  const px = quad.map((p) => ({ x: p.x * width, y: p.y * height }));
  const reach = Math.max(4, Math.round(Math.max(width, height) * 0.012));
  const lines = [];
  for (let s = 0; s < 4; s++) {
    const a = px[s];
    const b = px[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const samples = Math.max(16, Math.min(120, Math.round(len / 6)));
    const points = [];
    let best = 0;
    const found = [];
    for (let k = 0; k < samples; k++) {
      const t = 0.1 + (0.8 * k) / (samples - 1);
      const cx = a.x + (b.x - a.x) * t;
      const cy = a.y + (b.y - a.y) * t;
      let top = 0;
      let at = null;
      for (let d = -reach; d <= reach; d++) {
        const x = Math.round(cx + d * nx);
        const y = Math.round(cy + d * ny);
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
        const { gx, gy } = gradientAt(y * width + x);
        const strength = Math.abs(gx * nx + gy * ny);
        if (strength > top) [top, at] = [strength, { x: cx + d * nx, y: cy + d * ny }];
      }
      if (at) found.push({ ...at, strength: top });
      best = Math.max(best, top);
    }
    for (const p of found) if (p.strength > best * 0.35) points.push(p);
    lines.push(fitLine(points, samples * 0.35) ?? lineThrough(a, b));
  }
  const corners = [3, 0, 1, 2].map((prev, s) => intersectLines(lines[prev], lines[s]));
  if (corners.some((c) => !c)) return quad;
  const refined = corners.map((c) => ({ x: c.x / width, y: c.y / height }));
  // Distrust a snap that moved any corner a long way.
  const moved = Math.max(...refined.map((p, i) => Math.hypot(p.x - quad[i].x, p.y - quad[i].y)));
  if (moved > 0.06 || !plausibleQuad(refined)) return quad;
  return refined;
}

function lineThrough(a, b) {
  const theta = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  return { theta, rho: a.x * Math.cos(theta) + a.y * Math.sin(theta) };
}

/**
 * Finds the page in a photo. Candidate outlines come from straight edges
 * (pairs of roughly opposite lines) and from bright or off-background
 * regions; each is scored by how much of its four sides runs along a real
 * edge, and the winner is snapped onto the paper's edges at higher
 * resolution. Returns null when nothing convincing is found so the caller
 * can fall back to manual corners.
 *
 * @param {HTMLCanvasElement} source
 * @returns {Array<{x: number, y: number}> | null} normalized quad
 */
export function detectDocument(source) {
  const image = sample(source, DETECT_SIZE, 1);
  const { width, height } = image;
  const { gx, gy } = gradients(image);
  const edges = cannyEdges(gx, gy, width, height);
  const field = { gx, gy, edges, width, height, gray: image.gray, chroma: image.chroma };

  const lines = houghLines(edges, gx, gy, width, height);
  // The photo's own borders stand in for a side that runs off-frame.
  const borders = [
    { theta: 0, rho: 0 },
    { theta: 0, rho: width - 1 },
    { theta: Math.PI / 2, rho: 0 },
    { theta: Math.PI / 2, rho: height - 1 },
  ];
  const lineQuads = quadsFromLines([...lines, ...borders], width, height);
  const regionQuads = quadsFromRegions(image);
  const candidates = [...lineQuads, ...regionQuads];
  let best = null;
  let bestScore = 0;
  for (const quad of candidates) {
    const score = scoreQuad(field, quad);
    if (score > bestScore) [best, bestScore] = [quad, score];
  }
  if (!best || bestScore < MIN_SCORE) return null;

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const normalized = best.map((p) => ({ x: p.x / width, y: p.y / height }));
  return refineQuad(source, normalized).map((p) => ({ x: clamp(p.x), y: clamp(p.y) }));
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
