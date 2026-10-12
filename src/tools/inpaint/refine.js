/**
 * Narrows a rough brush mark down to the watermark inside it.
 *
 * Watermarks are thin strokes, lighter or darker than what is under them.
 * A grey "opening" (min filter, then max filter) wipes out light strokes
 * thinner than the filter while keeping the rest of the picture, so the
 * difference between the image and its opening is large only on light thin
 * strokes (a "top-hat"); a "closing" does the same for dark ones. Inside the
 * mark, pixels that stand out that way are kept, grown a little to cover
 * their soft edges, and the rest of the mark is let go, so the AI fills a
 * few strokes instead of a whole band of the picture.
 */

/** How many times its surroundings' average a pixel must stand out by. */
const LOCAL_FACTOR = 1.3;

/** Sum over a (2 * radius + 1) square around each pixel, via a summed-area table. */
function boxSum(values, width, height, radius) {
  const table = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += values[y * width + x];
      table[(y + 1) * (width + 1) + x + 1] = table[y * (width + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      out[y * width + x] = table[y1 * (width + 1) + x1] - table[y0 * (width + 1) + x1] - table[y1 * (width + 1) + x0] + table[y0 * (width + 1) + x0];
    }
  }
  return out;
}

/** Sliding min or max over `radius` px each way, along rows then columns. */
function filter(src, width, height, radius, pick) {
  const pass = (input, count, length, at) => {
    const out = new Uint8Array(input.length);
    for (let line = 0; line < count; line++) {
      for (let i = 0; i < length; i++) {
        let v = input[at(line, i)];
        const lo = Math.max(0, i - radius);
        const hi = Math.min(length - 1, i + radius);
        for (let j = lo; j <= hi; j++) v = pick(v, input[at(line, j)]);
        out[at(line, i)] = v;
      }
    }
    return out;
  };
  const rows = pass(src, height, width, (y, x) => y * width + x);
  return pass(rows, width, height, (x, y) => y * width + x);
}

/**
 * @param {Uint8ClampedArray} rgba  the image, at the mask's size
 * @param {Uint8Array} mark  1 where the user painted
 * @param {number} strokeRadius  about half the widest watermark stroke, in px
 * @returns {Uint8Array} the narrowed mask, or `mark` itself if nothing stood out
 */
export function refineMark(rgba, mark, width, height, strokeRadius) {
  const n = width * height;
  const gray = new Uint8Array(n);
  for (let p = 0; p < n; p++) gray[p] = 0.299 * rgba[p * 4] + 0.587 * rgba[p * 4 + 1] + 0.114 * rgba[p * 4 + 2];
  const r = Math.max(2, Math.round(strokeRadius));
  const opened = filter(filter(gray, width, height, r, Math.min), width, height, r, Math.max);
  const closed = filter(filter(gray, width, height, r, Math.max), width, height, r, Math.min);

  // Which way the watermark goes: compare how much light and dark stands out.
  let light = 0;
  let dark = 0;
  let marked = 0;
  for (let p = 0; p < n; p++) {
    if (!mark[p]) continue;
    marked++;
    light += gray[p] - opened[p];
    dark += closed[p] - gray[p];
  }
  if (!marked) return mark;
  const lightWins = light >= dark;
  const strength = new Float32Array(n);
  const inMark = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    if (!mark[p]) continue;
    strength[p] = lightWins ? gray[p] - opened[p] : closed[p] - gray[p];
    inMark[p] = 1;
  }
  // Stands out compared with its own surroundings: on a flat wall a faint
  // stroke is plenty, in foliage only a clearly stronger one counts.
  const window = r * 3;
  const localSum = boxSum(strength, width, height, window);
  const localCount = boxSum(inMark, width, height, window);
  const core = new Uint8Array(n);
  let kept = 0;
  for (let p = 0; p < n; p++) {
    if (!mark[p]) continue;
    const local = localSum[p] / Math.max(1, localCount[p]);
    if (strength[p] >= Math.max(8, local * LOCAL_FACTOR)) {
      core[p] = 1;
      kept++;
    }
  }
  // Nothing clearly stood out (a solid logo, an object): use the whole mark.
  if (kept < marked * 0.03) return mark;
  // Grow over the strokes' soft edges, never past what was painted.
  const grown = filter(core, width, height, Math.max(2, Math.round(r / 2)), Math.max);
  for (let p = 0; p < n; p++) grown[p] = grown[p] && mark[p] ? 1 : 0;
  return grown;
}
