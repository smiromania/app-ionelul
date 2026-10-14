/**
 * The colour key of the video background remover: finding the background
 * colour and keying it out. Plain pixel maths with no browser APIs, so the
 * MCP server runs it too.
 */

/** sRGB to Y, Cb, Cr (BT.601, full range, Cb/Cr centred on 0). */
const toYcc = (r, g, b) => [0.299 * r + 0.587 * g + 0.114 * b, -0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b];

/**
 * The background colour guessed from the frame's border: the most common
 * colour (in 32 levels per channel) of a ring 6% wide, averaged.
 */
export function detectKeyColor({ data, width, height }) {
  const ring = Math.max(2, Math.round(Math.min(width, height) * 0.06));
  const buckets = new Map();
  const step = Math.max(1, Math.floor((width * height) / 60000));
  for (let y = 0; y < height; y += step) {
    const edgeRow = y < ring || y >= height - ring;
    for (let x = 0; x < width; x += edgeRow ? step : 1) {
      if (!edgeRow && x >= ring && x < width - ring) x = width - ring;
      const p = (y * width + x) * 4;
      const key = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3);
      const bucket = buckets.get(key) ?? [0, 0, 0, 0];
      bucket[0] += data[p];
      bucket[1] += data[p + 1];
      bucket[2] += data[p + 2];
      bucket[3]++;
      buckets.set(key, bucket);
    }
  }
  let best = [0, 177, 64, 1];
  for (const bucket of buckets.values()) if (bucket[3] > best[3]) best = bucket;
  return best.slice(0, 3).map((sum) => Math.round(sum / best[3]));
}

export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const rgbToHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/**
 * Colour key, in place: alpha from the chroma distance to `key`, from fully
 * transparent below `tolerance` to opaque past `tolerance + softness`
 * (both 0-100), and `spill` (0-100) of the key's tint taken out of what stays.
 */
export function chromaKey(image, { key, tolerance, softness, spill }) {
  const { data } = image;
  const [, kcb, kcr] = toYcc(...key);
  const klen = Math.hypot(kcb, kcr) || 1;
  const [ux, uy] = [kcb / klen, kcr / klen];
  // Chroma distances run to about 180; the sliders map onto the useful part of that.
  const low = tolerance * 1.2;
  const band = Math.max(1, softness * 1.2);
  const amount = spill / 100;
  for (let p = 0; p < data.length; p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    let [y, cb, cr] = toYcc(r, g, b);
    const distance = Math.hypot(cb - kcb, cr - kcr);
    const alpha = Math.min(1, Math.max(0, (distance - low) / band));
    data[p + 3] = Math.round(data[p + 3] * alpha);
    if (amount && alpha > 0) {
      // Remove the part of the pixel's tint that points towards the key colour.
      const along = cb * ux + cr * uy;
      if (along > 0) {
        cb -= ux * along * amount;
        cr -= uy * along * amount;
        data[p] = y + 1.402 * cr;
        data[p + 1] = y - 0.344136 * cb - 0.714136 * cr;
        data[p + 2] = y + 1.772 * cb;
      }
    }
  }
  return image;
}
