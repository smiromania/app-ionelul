/** Picture quality: PSNR and SSIM of the brightness, and the Bjøntegaard rate difference. */

/** The brightness (BT.709 weights) of RGBA pixels. */
export function luma(data) {
  const out = new Uint8Array(data.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]);
  return out;
}

/** In dB; identical pictures count as 100. */
export function psnr(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return sum ? Math.min(100, 10 * Math.log10((255 * 255 * a.length) / sum)) : 100;
}

/** Mean SSIM over 8×8 windows, four pixels apart. */
export function ssim(a, b, width, height) {
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let total = 0;
  let windows = 0;
  for (let y = 0; y + 8 <= height; y += 4)
    for (let x = 0; x + 8 <= width; x += 4) {
      let sa = 0;
      let sb = 0;
      let saa = 0;
      let sbb = 0;
      let sab = 0;
      for (let j = 0; j < 8; j++)
        for (let i = 0, at = (y + j) * width + x; i < 8; i++, at++) {
          const p = a[at];
          const q = b[at];
          sa += p;
          sb += q;
          saa += p * p;
          sbb += q * q;
          sab += p * q;
        }
      const ma = sa / 64;
      const mb = sb / 64;
      const va = saa / 64 - ma * ma;
      const vb = sbb / 64 - mb * mb;
      const cov = sab / 64 - ma * mb;
      total += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      windows++;
    }
  return windows ? total / windows : 1;
}

// Least-squares cubic through (x, y), by Gaussian elimination.
function cubic(xs, ys) {
  const m = Array.from({ length: 4 }, (_, r) => [...Array.from({ length: 4 }, (__, c) => xs.reduce((sum, x) => sum + x ** (r + c), 0)), xs.reduce((sum, x, i) => sum + x ** r * ys[i], 0)]);
  for (let c = 0; c < 4; c++) {
    const pivot = m.slice(c).reduce((best, row, i) => (Math.abs(row[c]) > Math.abs(m[best][c]) ? c + i : best), c);
    if (Math.abs(m[pivot][c]) < 1e-9) return null;
    [m[c], m[pivot]] = [m[pivot], m[c]];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const k = m[r][c] / m[c][c];
      for (let i = c; i < 5; i++) m[r][i] -= k * m[c][i];
    }
  }
  return m.map((row, i) => row[4] / row[i]);
}

/**
 * BD-rate: how many percent more (or fewer, below zero) bits `test` needs than
 * `anchor` for the same PSNR. Points are { kbps, psnr }; null under four points
 * or when the quality ranges don't overlap.
 */
export function bdRate(anchor, test) {
  if (anchor.length < 4 || test.length < 4) return null;
  const range = (points) => [Math.min(...points.map((p) => p.psnr)), Math.max(...points.map((p) => p.psnr))];
  const [a, b] = [range(anchor), range(test)];
  const low = Math.max(a[0], b[0]);
  const high = Math.min(a[1], b[1]);
  if (high - low < 0.5) return null;
  const middle = (low + high) / 2;
  const integral = (points) => {
    const k = cubic(points.map((p) => p.psnr - middle), points.map((p) => Math.log10(p.kbps)));
    if (!k) return null;
    const at = (x) => k.reduce((sum, value, i) => sum + (value * x ** (i + 1)) / (i + 1), 0);
    return at(high - middle) - at(low - middle);
  };
  const [ia, ib] = [integral(anchor), integral(test)];
  if (ia == null || ib == null) return null;
  return (10 ** ((ib - ia) / (high - low)) - 1) * 100;
}
