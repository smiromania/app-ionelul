/**
 * Gaussian blur on a canvas, done in JavaScript.
 *
 * The canvas `filter` property (ctx.filter = 'blur(…)') is ignored by Safari
 * on iPhone and iPad, which silently drew the image unblurred. This gives the
 * same result in every browser: three box blurs approximate a Gaussian, and
 * large radii are computed on a downscaled copy (a blur that strong has no
 * fine detail to lose), so cost stays low whatever the radius.
 */

/** Box widths whose three passes match a Gaussian of standard deviation `sigma`. */
function boxesForGauss(sigma) {
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let wl = Math.floor(ideal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  return [0, 1, 2].map((i) => ((i < m ? wl : wu) - 1) / 2);
}

/** One box blur pass along rows (horizontal) or columns, edges clamped. */
function boxPass(src, dst, width, height, r, horizontal) {
  if (r < 1) {
    dst.set(src);
    return;
  }
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const step = horizontal ? 4 : width * 4;
  const scale = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width * 4 : line * 4;
    const last = start + (length - 1) * step;
    for (let c = 0; c < 4; c++) {
      // Running sum over [i - r, i + r], reading past the ends as the edge pixel.
      let sum = src[start + c] * (r + 1);
      for (let i = 1; i <= r; i++) sum += src[Math.min(start + i * step, last) + c];
      for (let i = 0, o = start; i < length; i++, o += step) {
        dst[o + c] = sum * scale;
        const add = Math.min(i + r + 1, length - 1);
        const sub = Math.max(i - r, 0);
        sum += src[start + add * step + c] - src[start + sub * step + c];
      }
    }
  }
}

/**
 * Returns a new canvas with `source` blurred. `radius` means the same as the
 * CSS blur() radius (the Gaussian's standard deviation), in source pixels.
 * Transparent areas don't darken the result: colours are blurred premultiplied.
 */
export function blurCanvas(source, radius) {
  const width = source.width;
  const height = source.height;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const octx = out.getContext('2d');
  if (radius <= 0.2 || !width || !height) {
    octx.drawImage(source, 0, 0);
    return out;
  }

  // Work at a scale where the radius is at most ~4 px.
  const k = Math.max(1, radius / 4);
  const sw = Math.max(1, Math.round(width / k));
  const sh = Math.max(1, Math.round(height / k));
  const small = document.createElement('canvas');
  small.width = sw;
  small.height = sh;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(source, 0, 0, sw, sh);
  const image = sctx.getImageData(0, 0, sw, sh);
  const px = image.data;

  const a = new Float32Array(px.length);
  for (let i = 0; i < px.length; i += 4) {
    const alpha = px[i + 3] / 255;
    a[i] = px[i] * alpha;
    a[i + 1] = px[i + 1] * alpha;
    a[i + 2] = px[i + 2] * alpha;
    a[i + 3] = px[i + 3];
  }
  const b = new Float32Array(px.length);
  for (const r of boxesForGauss(radius / k)) {
    boxPass(a, b, sw, sh, Math.round(r), true);
    boxPass(b, a, sw, sh, Math.round(r), false);
  }
  for (let i = 0; i < px.length; i += 4) {
    const alpha = a[i + 3];
    const unmul = alpha > 0 ? 255 / alpha : 0;
    px[i] = a[i] * unmul;
    px[i + 1] = a[i + 1] * unmul;
    px[i + 2] = a[i + 2] * unmul;
    px[i + 3] = alpha;
  }
  sctx.putImageData(image, 0, 0);

  octx.imageSmoothingQuality = 'high';
  octx.drawImage(small, 0, 0, width, height);
  return out;
}
