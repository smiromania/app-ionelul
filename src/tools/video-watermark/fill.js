/**
 * Pixel work for the video watermark remover: the marked area of each frame
 * is filled smoothly from its edges (push-pull), blurred, or inpainted by AI,
 * and a static watermark can be found on its own from a few sample frames.
 * Pure functions on RGBA arrays, so they run the same in the page and tests.
 */

/** Bounding box [x0, y0, x1, y1) of the marked pixels, grown by `pad`; null when nothing is marked. */
export function maskBounds(mask, width, height, pad = 0) {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (!mask[row + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(width, x1 + pad + 1), Math.min(height, y1 + pad + 1)];
}

/** `mask` grown by `radius` pixels (square), as a new array. */
export function dilate(mask, width, height, radius) {
  if (radius < 1) return mask.slice();
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    let run = -Infinity;
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) run = x;
      if (x - run <= radius) rows[y * width + x] = 1;
    }
    run = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[y * width + x]) run = x;
      if (run - x <= radius) rows[y * width + x] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let run = -Infinity;
    for (let y = 0; y < height; y++) {
      if (rows[y * width + x]) run = y;
      if (y - run <= radius) out[y * width + x] = 1;
    }
    run = Infinity;
    for (let y = height - 1; y >= 0; y--) {
      if (rows[y * width + x]) run = y;
      if (run - y <= radius) out[y * width + x] = 1;
    }
  }
  return out;
}

/**
 * Fills the marked pixels of `rgba` in place with a smooth blend of the
 * colours around them (push-pull: averaged down a pyramid of known pixels,
 * then pulled back up with bilinear upsampling, so there are no blocks).
 */
export function smoothFill(rgba, mask, width, height) {
  const levels = [];
  let w = width;
  let h = height;
  let color = new Float32Array(w * h * 3);
  let weight = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (mask[p]) continue;
    weight[p] = 1;
    color[p * 3] = rgba[p * 4];
    color[p * 3 + 1] = rgba[p * 4 + 1];
    color[p * 3 + 2] = rgba[p * 4 + 2];
  }
  levels.push({ w, h, color, weight });
  // Push: halve until one pixel, keeping weighted colour sums.
  while (w > 1 || h > 1) {
    const nw = Math.ceil(w / 2);
    const nh = Math.ceil(h / 2);
    const nc = new Float32Array(nw * nh * 3);
    const nwt = new Float32Array(nw * nh);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const wt = weight[p];
        if (!wt) continue;
        const q = (y >> 1) * nw + (x >> 1);
        nwt[q] += wt;
        nc[q * 3] += color[p * 3] * wt;
        nc[q * 3 + 1] += color[p * 3 + 1] * wt;
        nc[q * 3 + 2] += color[p * 3 + 2] * wt;
      }
    }
    for (let q = 0; q < nw * nh; q++) {
      if (!nwt[q]) continue;
      nc[q * 3] /= nwt[q];
      nc[q * 3 + 1] /= nwt[q];
      nc[q * 3 + 2] /= nwt[q];
      nwt[q] = Math.min(1, nwt[q]);
    }
    w = nw;
    h = nh;
    color = nc;
    weight = nwt;
    levels.push({ w, h, color, weight });
  }
  // Pull: each level's gaps take the coarser level, sampled bilinearly.
  for (let l = levels.length - 2; l >= 0; l--) {
    const fine = levels[l];
    const coarse = levels[l + 1];
    for (let y = 0; y < fine.h; y++) {
      const cy = Math.min(coarse.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const y0 = Math.floor(cy);
      const y1 = Math.min(coarse.h - 1, y0 + 1);
      const fy = cy - y0;
      for (let x = 0; x < fine.w; x++) {
        const p = y * fine.w + x;
        const wt = fine.weight[p];
        if (wt >= 1) continue;
        const cx = Math.min(coarse.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
        const x0 = Math.floor(cx);
        const x1 = Math.min(coarse.w - 1, x0 + 1);
        const fx = cx - x0;
        for (let c = 0; c < 3; c++) {
          const top = coarse.color[(y0 * coarse.w + x0) * 3 + c] * (1 - fx) + coarse.color[(y0 * coarse.w + x1) * 3 + c] * fx;
          const bottom = coarse.color[(y1 * coarse.w + x0) * 3 + c] * (1 - fx) + coarse.color[(y1 * coarse.w + x1) * 3 + c] * fx;
          const up = top * (1 - fy) + bottom * fy;
          fine.color[p * 3 + c] = fine.color[p * 3 + c] * wt + up * (1 - wt);
        }
        fine.weight[p] = 1;
      }
    }
  }
  const { color: filled } = levels[0];
  for (let p = 0; p < width * height; p++) {
    if (!mask[p]) continue;
    rgba[p * 4] = filled[p * 3];
    rgba[p * 4 + 1] = filled[p * 3 + 1];
    rgba[p * 4 + 2] = filled[p * 3 + 2];
  }
  return rgba;
}

/** Box blur of one RGB channel set, `radius` px, in place (three passes look Gaussian). */
function boxBlur(rgba, width, height, radius) {
  const tmp = new Float32Array(width * height * 3);
  const src = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p++) for (let c = 0; c < 3; c++) src[p * 3 + c] = rgba[p * 4 + c];
  for (let pass = 0; pass < 3; pass++) {
    for (const [a, b, len, count, step, stride] of [
      [src, tmp, width, height, 1, width],
      [tmp, src, height, width, width, 1],
    ]) {
      for (let line = 0; line < count; line++) {
        const base = line * stride;
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let i = -radius; i <= radius; i++) sum += a[(base + Math.min(len - 1, Math.max(0, i)) * step) * 3 + c];
          for (let i = 0; i < len; i++) {
            b[(base + i * step) * 3 + c] = sum / (2 * radius + 1);
            const out = Math.max(0, i - radius);
            const into = Math.min(len - 1, i + radius + 1);
            sum += a[(base + into * step) * 3 + c] - a[(base + out * step) * 3 + c];
          }
        }
      }
    }
  }
  for (let p = 0; p < width * height; p++) for (let c = 0; c < 3; c++) rgba[p * 4 + c] = src[p * 3 + c];
}

/** Blurs the marked pixels of `rgba` in place: the watermark is hidden, not removed. */
export function blurFill(rgba, mask, width, height, radius) {
  const blurred = rgba.slice();
  boxBlur(blurred, width, height, Math.max(1, Math.round(radius)));
  for (let p = 0; p < width * height; p++) {
    if (!mask[p]) continue;
    for (let c = 0; c < 3; c++) rgba[p * 4 + c] = blurred[p * 4 + c];
  }
  return rgba;
}

/** Luminance gradient magnitude (|dx| + |dy| of a 3x3 Sobel, 0-2040). */
function gradient(rgba, width, height) {
  const luma = new Float32Array(width * height);
  for (let p = 0; p < luma.length; p++) luma[p] = 0.299 * rgba[p * 4] + 0.587 * rgba[p * 4 + 1] + 0.114 * rgba[p * 4 + 2];
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const dx = luma[p - width + 1] + 2 * luma[p + 1] + luma[p + width + 1] - luma[p - width - 1] - 2 * luma[p - 1] - luma[p + width - 1];
      const dy = luma[p + width - 1] + 2 * luma[p + width] + luma[p + width + 1] - luma[p - width - 1] - 2 * luma[p - width] - luma[p - width + 1];
      out[p] = Math.abs(dx) + Math.abs(dy);
    }
  }
  return out;
}

/** Fills enclosed gaps of `mask` in place: pixels the frame's border can't reach without crossing it. */
function fillHoles(mask, width, height) {
  const outside = new Uint8Array(mask.length);
  const stack = [];
  const visit = (p) => {
    if (!mask[p] && !outside[p]) {
      outside[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (stack.length) {
    const p = stack.pop();
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < mask.length - width) visit(p + width);
  }
  for (let p = 0; p < mask.length; p++) if (!outside[p]) mask[p] = 1;
}

/** Connected areas of `mask` (4-neighbour), each as { pixels: number[], box: [x0, y0, x1, y1] }. */
function components(mask, width) {
  const seen = new Uint8Array(mask.length);
  const found = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const pixels = [];
    const stack = [start];
    seen[start] = 1;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
    while (stack.length) {
      const p = stack.pop();
      pixels.push(p);
      const x = p % width;
      const y = (p - x) / width;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (q >= 0 && q < mask.length && mask[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    found.push({ pixels, box: [x0, y0, x1 + 1, y1 + 1] });
  }
  return found;
}

/**
 * Finds a static overlay (logo, channel bug, text) from sample frames of the
 * same size: edges that are there in every frame while the picture under
 * them changes. Returns the mask (1 = watermark) and the share of the frame
 * it covers; on a still camera the scene's own edges count too, so the
 * result is a starting point to check, not final.
 */
export function detectStatic(frames, width, height) {
  const n = frames.length;
  const persistent = new Float32Array(width * height).fill(Infinity);
  const lo = new Float32Array(width * height).fill(Infinity);
  const hi = new Float32Array(width * height).fill(-Infinity);
  for (const rgba of frames) {
    const grad = gradient(rgba, width, height);
    for (let p = 0; p < grad.length; p++) {
      if (grad[p] < persistent[p]) persistent[p] = grad[p];
      const luma = 0.299 * rgba[p * 4] + 0.587 * rgba[p * 4 + 1] + 0.114 * rgba[p * 4 + 2];
      if (luma < lo[p]) lo[p] = luma;
      if (luma > hi[p]) hi[p] = luma;
    }
  }
  // Movement anywhere in the frame: without it, nothing tells an overlay from the scene.
  let moving = 0;
  for (let p = 0; p < lo.length; p++) if (hi[p] - lo[p] > 24) moving++;
  const edges = new Uint8Array(width * height);
  if (n >= 2 && moving / lo.length > 0.05) for (let p = 0; p < edges.length; p++) edges[p] = persistent[p] > 90 ? 1 : 0;

  const grown = dilate(edges, width, height, Math.max(1, Math.round(width / 160)));
  fillHoles(grown, width, height);
  const minArea = Math.max(12, (width * height) / 4000);
  const mask = new Uint8Array(width * height);
  for (const { pixels, box } of components(grown, width)) {
    const boxArea = (box[2] - box[0]) * (box[3] - box[1]);
    // Specks are noise; something spanning most of the frame is the scene, not a watermark.
    if (pixels.length < minArea || boxArea > width * height * 0.35) continue;
    for (const p of pixels) mask[p] = 1;
  }
  const result = dilate(mask, width, height, Math.max(1, Math.round(width / 200)));
  let covered = 0;
  for (const value of result) covered += value;
  return { mask: result, share: covered / result.length };
}

/** The separate marked areas of `mask` as boxes { x, y, width, height }, largest first. */
export function maskRegions(mask, width) {
  return components(mask, width)
    .map(({ box: [x0, y0, x1, y1] }) => ({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }))
    .sort((a, b) => b.width * b.height - a.width * a.height);
}
