/**
 * Unsharp mask on luminance: the difference between the image and a blurred
 * copy is added back. Working on brightness only avoids coloured halos, and
 * one float channel keeps memory low on large images.
 */

/** Box radii whose three passes match a Gaussian of standard deviation `sigma`. */
function boxesForGauss(sigma) {
  const ideal = Math.sqrt(4 * sigma * sigma + 1);
  let wl = Math.floor(ideal);
  if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  return [0, 1, 2].map((i) => Math.max(1, ((i < m ? wl : wl + 2) - 1) / 2));
}

/** One box blur pass over a single channel, along rows or columns, edges clamped. */
function boxPass(src, dst, width, height, r, horizontal) {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const step = horizontal ? 1 : width;
  const scale = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width : line;
    const last = start + (length - 1) * step;
    let sum = src[start] * (r + 1);
    for (let i = 1; i <= r; i++) sum += src[Math.min(start + i * step, last)];
    for (let i = 0, o = start; i < length; i++, o += step) {
      dst[o] = sum * scale;
      sum += src[start + Math.min(i + r + 1, length - 1) * step] - src[start + Math.max(i - r, 0) * step];
    }
  }
}

/**
 * Sharpens `imageData` in place. `amount` is 0..100; `radius` is the blur's
 * standard deviation in pixels.
 */
export function sharpenImageData(imageData, amount, radius = 1) {
  if (amount <= 0) return imageData;
  const { width, height, data } = imageData;
  const count = width * height;
  const luma = new Float32Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) luma[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];

  const a = Float32Array.from(luma);
  const b = new Float32Array(count);
  for (const r of boxesForGauss(radius)) {
    boxPass(a, b, width, height, Math.round(r), true);
    boxPass(b, a, width, height, Math.round(r), false);
  }

  const strength = (amount / 100) * 1.5;
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const detail = luma[i] - a[i];
    // Tiny differences are noise: leaving them keeps flat areas clean.
    if (Math.abs(detail) < 2) continue;
    const delta = detail * strength;
    data[p] += delta;
    data[p + 1] += delta;
    data[p + 2] += delta;
  }
  return imageData;
}

/** Sharpens a canvas in place; see sharpenImageData. */
export function sharpenCanvas(canvas, amount, radius) {
  if (amount <= 0) return canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  ctx.putImageData(sharpenImageData(image, amount, radius), 0, 0);
  return canvas;
}

/** A radius that looks the same at any size, for previews drawn smaller than the export. */
export function sharpenRadius(width, height) {
  return Math.max(0.8, Math.max(width, height) / 1500);
}
