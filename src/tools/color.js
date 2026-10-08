/**
 * Colour parsing, conversion and contrast. Colours are kept as sRGB
 * {r, g, b} in 0-255 (floats; rounded only for display) plus alpha 0-1.
 * Formulas: CSS Color 4 (sRGB, HSL, HWB, Lab/LCH D50, OKLab/OKLCH) and
 * WCAG 2.x relative luminance.
 */

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const round = (v, d = 0) => {
  const f = 10 ** d;
  return Math.round(v * f) / f;
};

// sRGB <-> linear
const toLinear = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.sign(v) * Math.abs(v) ** (1 / 2.4) - 0.055);

const mul = (m, [a, b, c]) => [m[0] * a + m[1] * b + m[2] * c, m[3] * a + m[4] * b + m[5] * c, m[6] * a + m[7] * b + m[8] * c];

// Linear sRGB <-> XYZ D65, and Bradford D65 <-> D50 (CSS Color 4).
const RGB_XYZ = [0.4123907993, 0.3575843394, 0.1804807884, 0.2126390059, 0.7151686788, 0.0721923054, 0.0193308187, 0.1191947798, 0.9505321522];
const XYZ_RGB = [3.2409699419, -1.5373831776, -0.4986107603, -0.9692436363, 1.8759675015, 0.0415550574, 0.0556300797, -0.2039769589, 1.0569715142];
const D65_D50 = [1.0479298208, 0.0229467934, -0.0501922295, 0.0296278156, 0.990434484, -0.0170738250, -0.0092430581, 0.0150551448, 0.7518742899];
const D50_D65 = [0.9554734528, -0.0230985368, 0.0632593086, -0.0283697069, 1.0099954580, 0.0210413988, 0.0123140016, -0.0205076964, 1.3303659366];
const D50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];

// OKLab (Björn Ottosson)
const LMS = [0.4122214708, 0.5363325363, 0.0514459929, 0.2119034982, 0.6806995451, 0.1073969566, 0.0883024619, 0.2817188376, 0.6299787005];
const LMS_LAB = [0.2104542553, 0.793617785, -0.0040720468, 1.9779984951, -2.428592205, 0.4505937099, 0.0259040371, 0.7827717662, -0.808675766];
const LAB_LMS = [1, 0.3963377774, 0.2158037573, 1, -0.1055613458, -0.0638541728, 1, -0.0894841775, -1.291485548];
const LMS_RGB = [4.0767416621, -3.3077115913, 0.2309699292, -1.2684380046, 2.6097574011, -0.3413193965, -0.0041960863, -0.7034186147, 1.707614701];

export function toOklab({ r, g, b }) {
  const lms = mul(LMS, [toLinear(r), toLinear(g), toLinear(b)]).map(Math.cbrt);
  return mul(LMS_LAB, lms);
}
export function fromOklab([L, a, bb]) {
  const lms = mul(LAB_LMS, [L, a, bb]).map((v) => v ** 3);
  const [r, g, b] = mul(LMS_RGB, lms).map(fromLinear);
  return { r, g, b };
}

function toLab({ r, g, b }) {
  const xyz = mul(D65_D50, mul(RGB_XYZ, [toLinear(r), toLinear(g), toLinear(b)]));
  const e = 216 / 24389;
  const k = 24389 / 27;
  const [fx, fy, fz] = xyz.map((v, i) => {
    const t = v / D50[i];
    return t > e ? Math.cbrt(t) : (k * t + 16) / 116;
  });
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function fromLab([L, a, bb]) {
  const e = 216 / 24389;
  const k = 24389 / 27;
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - bb / 200;
  const xyz = [fx ** 3 > e ? fx ** 3 : (116 * fx - 16) / k, L > k * e ? fy ** 3 : L / k, fz ** 3 > e ? fz ** 3 : (116 * fz - 16) / k].map(
    (v, i) => v * D50[i],
  );
  const [r, g, b] = mul(XYZ_RGB, mul(D50_D65, xyz)).map(fromLinear);
  return { r, g, b };
}

const toPolar = ([L, a, b]) => {
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [L, C, C < 1e-4 ? 0 : H];
};
const fromPolar = ([L, C, H]) => [L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)];

function toHsl({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s * 100, l * 100];
}
function fromHsl([h, s, l]) {
  s /= 100;
  l /= 100;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return { r: f(0), g: f(8), b: f(4) };
}
function toHsv({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  const [h] = toHsl({ r, g, b });
  return [h, max ? (d / max) * 100 : 0, max * 100];
}
function fromHsv([h, s, v]) {
  s /= 100;
  v /= 100;
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return { r: f(5), g: f(3), b: f(1) };
}
function fromHwb([h, w, bl]) {
  w /= 100;
  bl /= 100;
  if (w + bl >= 1) {
    const grey = (255 * w) / (w + bl);
    return { r: grey, g: grey, b: grey };
  }
  const { r, g, b } = fromHsl([h, 100, 50]);
  const f = (c) => c * (1 - w - bl) + 255 * w;
  return { r: f(r), g: f(g), b: f(b) };
}
function toCmyk({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const k = 1 - Math.max(R, G, B);
  if (k >= 1) return [0, 0, 0, 100];
  return [((1 - R - k) / (1 - k)) * 100, ((1 - G - k) / (1 - k)) * 100, ((1 - B - k) / (1 - k)) * 100, k * 100];
}
function fromCmyk([c, m, y, k]) {
  const f = (v) => 255 * (1 - v / 100) * (1 - k / 100);
  return { r: f(c), g: f(m), b: f(y) };
}

/** CSS number with an optional % (scaled so 100% = `full`) or unit. */
function num(token, full = 1) {
  if (token == null) return NaN;
  const t = token.trim();
  if (t === 'none') return 0;
  if (t.endsWith('%')) return (parseFloat(t) / 100) * full;
  if (t.endsWith('deg')) return parseFloat(t);
  if (t.endsWith('turn')) return parseFloat(t) * 360;
  if (t.endsWith('rad')) return (parseFloat(t) * 180) / Math.PI;
  return parseFloat(t);
}

let probe = null;
/** Named colours and anything else CSS knows, via the browser. */
function parseWithBrowser(input) {
  if (typeof document === 'undefined') return null;
  probe ??= document.createElement('canvas').getContext('2d');
  probe.fillStyle = '#010203';
  probe.fillStyle = input;
  const out = probe.fillStyle;
  if (out === '#010203' && !/^#?010203$/i.test(input.trim()) && !/rgb\(\s*1\D+2\D+3\s*\)/.test(input)) return null;
  return parse(out, false);
}

/**
 * Parses hex, rgb(), hsl(), hwb(), hsv(), cmyk(), lab(), lch(), oklab(),
 * oklch() and CSS colour names. Returns { r, g, b, a } or null.
 */
export function parse(input, allowBrowser = true) {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  const hex = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? round(parseInt(h.slice(6, 8), 16) / 255, 3) : 1,
    };
  }
  const fn = /^([a-z]+)\(\s*(.*?)\s*\)$/.exec(s);
  if (fn) {
    const [name, body] = [fn[1], fn[2]];
    const [main, alphaPart] = body.split('/');
    const parts = main.split(/[\s,]+/).filter(Boolean);
    const alpha = alphaPart != null ? num(alphaPart, 1) : parts.length === 4 && /^(rgba?|hsla?)$/.test(name) ? num(parts[3], 1) : 1;
    const p = parts.slice(0, name === 'cmyk' ? 4 : 3);
    let rgb = null;
    if (name === 'rgb' || name === 'rgba') rgb = { r: num(p[0], 255), g: num(p[1], 255), b: num(p[2], 255) };
    else if (name === 'hsl' || name === 'hsla') rgb = fromHsl([num(p[0]), num(p[1], 100), num(p[2], 100)]);
    else if (name === 'hsv' || name === 'hsb') rgb = fromHsv([num(p[0]), num(p[1], 100), num(p[2], 100)]);
    else if (name === 'hwb') rgb = fromHwb([num(p[0]), num(p[1], 100), num(p[2], 100)]);
    else if (name === 'cmyk') rgb = fromCmyk([num(p[0], 100), num(p[1], 100), num(p[2], 100), num(p[3], 100)]);
    else if (name === 'lab') rgb = fromLab([num(p[0], 100), num(p[1], 125), num(p[2], 125)]);
    else if (name === 'lch') rgb = fromLab(fromPolar([num(p[0], 100), num(p[1], 150), num(p[2])]));
    else if (name === 'oklab') rgb = fromOklab([num(p[0], 1), num(p[1], 0.4), num(p[2], 0.4)]);
    else if (name === 'oklch') rgb = fromOklab(fromPolar([num(p[0], 1), num(p[1], 0.4), num(p[2])]));
    if (rgb && [rgb.r, rgb.g, rgb.b, alpha].every(Number.isFinite)) {
      return { r: clamp(rgb.r, 0, 255), g: clamp(rgb.g, 0, 255), b: clamp(rgb.b, 0, 255), a: clamp(alpha) };
    }
    return null;
  }
  return allowBrowser ? parseWithBrowser(s) : null;
}

const hex2 = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
export const toHex = ({ r, g, b, a = 1 }) => `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(a * 255) : ''}`;

/** Every format, as CSS-ready strings. */
export function formats(color) {
  const { r, g, b, a = 1 } = color;
  const alpha = a < 1 ? ` / ${round(a, 2)}` : '';
  const [rawH, s, l] = toHsl(color);
  const h = round(rawH) % 360;
  const [, sv, v] = toHsv(color);
  const [L, A, B] = toLab(color);
  const [, C, H] = toPolar([L, A, B]);
  const [oL, oA, oB] = toOklab(color);
  const [, oC, oH] = toPolar([oL, oA, oB]);
  const [c, m, y, k] = toCmyk(color);
  const whiteness = (Math.min(r, g, b) / 255) * 100;
  const blackness = (1 - Math.max(r, g, b) / 255) * 100;
  return {
    hex: toHex(color),
    rgb: `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)}${alpha})`,
    hsl: `hsl(${round(h)} ${round(s)}% ${round(l)}%${alpha})`,
    hwb: `hwb(${round(h)} ${round(whiteness)}% ${round(blackness)}%${alpha})`,
    hsv: `hsv(${round(h)} ${round(sv)}% ${round(v)}%)`,
    cmyk: `cmyk(${round(c)}% ${round(m)}% ${round(y)}% ${round(k)}%)`,
    lab: `lab(${round(L, 2)}% ${round(A, 2)} ${round(B, 2)}${alpha})`,
    lch: `lch(${round(L, 2)}% ${round(C, 2)} ${round(H, 1) % 360}${alpha})`,
    oklab: `oklab(${round(oL * 100, 2)}% ${round(oA, 4)} ${round(oB, 4)}${alpha})`,
    oklch: `oklch(${round(oL * 100, 2)}% ${round(oC, 4)} ${round(oH, 1) % 360}${alpha})`,
  };
}

/** WCAG 2.x relative luminance. */
export const luminance = ({ r, g, b }) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** Composites a translucent colour over an opaque one. */
export const over = (fg, bg) => {
  const a = fg.a ?? 1;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
};

export function contrast(fg, bg) {
  const [l1, l2] = [luminance(over(fg, bg)), luminance(bg)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const inGamut = ({ r, g, b }) => [r, g, b].every((v) => v >= -0.5 && v <= 255.5);

/** OKLCH lightness/chroma/hue, and back with gamut clipping by chroma reduction. */
export const toOklch = (color) => toPolar(toOklab(color));
export function fromOklch([L, C, H]) {
  let c = C;
  let rgb = fromOklab(fromPolar([L, c, H]));
  while (!inGamut(rgb) && c > 0.0005) {
    c *= 0.95;
    rgb = fromOklab(fromPolar([L, c, H]));
  }
  return { r: clamp(rgb.r, 0, 255), g: clamp(rgb.g, 0, 255), b: clamp(rgb.b, 0, 255), a: 1 };
}

/**
 * The closest colour to `fg` (same hue and chroma, lightness changed as
 * little as possible) that reaches `target` contrast on `bg`, or null.
 */
export function fixContrast(fg, bg, target) {
  const [L, C, H] = toOklch(fg);
  let best = null;
  for (const dir of [-1, 1]) {
    for (let step = 0; step <= 100; step++) {
      const l = L + (dir * step) / 100;
      if (l < 0 || l > 1) break;
      const candidate = fromOklch([l, C, H]);
      if (contrast(candidate, bg) >= target) {
        if (!best || step < best.step) best = { step, color: candidate };
        break;
      }
    }
  }
  return best?.color ?? null;
}

/** Tints and shades in even OKLCH lightness steps, light to dark. */
export function scale(color, steps = 9) {
  const [, C, H] = toOklch(color);
  return Array.from({ length: steps }, (_, i) => {
    const L = 0.97 - (i * (0.97 - 0.2)) / (steps - 1);
    // Very light and very dark tints can't hold much chroma.
    const c = C * Math.min(1, 4 * L * (1 - L) + 0.15);
    return fromOklch([L, c, H]);
  });
}

/** Colour harmonies by hue rotation in OKLCH. */
export function harmonies(color) {
  const [L, C, H] = toOklch(color);
  const rot = (deg) => fromOklch([L, C, (H + deg + 360) % 360]);
  return {
    complementary: [color, rot(180)],
    analogous: [rot(-30), color, rot(30)],
    triadic: [color, rot(120), rot(240)],
    split: [color, rot(150), rot(210)],
    tetradic: [color, rot(90), rot(180), rot(270)],
  };
}

/** Colour-vision deficiency simulation (Machado et al. 2009, severity 1), on linear RGB. */
const CVD = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
export function simulate(color, type) {
  if (type === 'achromatopsia') {
    const y = fromLinear(luminance(color));
    return { r: y, g: y, b: y, a: 1 };
  }
  const [r, g, b] = mul(CVD[type], [toLinear(color.r), toLinear(color.g), toLinear(color.b)]).map((v) => clamp(fromLinear(v), 0, 255));
  return { r, g, b, a: 1 };
}

/** Squared distance in OKLab, roughly perceptual. */
const dist = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

/**
 * Dominant colours of an image: k-means in OKLab on a sample of pixels,
 * seeded with k-means++ (deterministic, using a fixed pseudo-random sequence).
 * @param {ImageData} data
 * @returns {Array<{ color: {r,g,b,a}, share: number }>} largest first
 */
export function extractPalette(data, k = 6) {
  const { data: px, width, height } = data;
  const total = width * height;
  const stride = Math.max(1, Math.floor(total / 40000));
  const points = [];
  for (let i = 0; i < total; i += stride) {
    const o = i * 4;
    if (px[o + 3] < 128) continue;
    points.push(toOklab({ r: px[o], g: px[o + 1], b: px[o + 2] }));
  }
  if (!points.length) return [];
  let seed = 12345;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const centers = [points[Math.floor(random() * points.length)]];
  const d2 = points.map((p) => dist(p, centers[0]));
  while (centers.length < Math.min(k, points.length)) {
    const sum = d2.reduce((a, b) => a + b, 0);
    if (!sum) break;
    let target = random() * sum;
    let idx = 0;
    while (target > d2[idx] && idx < d2.length - 1) target -= d2[idx++];
    centers.push(points[idx]);
    points.forEach((p, i) => {
      d2[i] = Math.min(d2[i], dist(p, points[idx]));
    });
  }
  const assign = new Int32Array(points.length);
  for (let iter = 0; iter < 16; iter++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    let moved = 0;
    points.forEach((p, i) => {
      let best = 0;
      let bestD = Infinity;
      centers.forEach((c, j) => {
        const d = dist(p, c);
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      if (assign[i] !== best) moved++;
      assign[i] = best;
      const s = sums[best];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    });
    sums.forEach((s, j) => {
      if (s[3]) centers[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
    if (moved < points.length * 0.001) break;
  }
  const counts = centers.map(() => 0);
  assign.forEach((j) => counts[j]++);
  return centers
    .map((c, j) => {
      const rgb = fromOklab(c);
      return { color: { r: clamp(rgb.r, 0, 255), g: clamp(rgb.g, 0, 255), b: clamp(rgb.b, 0, 255), a: 1 }, share: counts[j] / points.length };
    })
    .filter((entry) => entry.share > 0)
    .sort((a, b) => b.share - a.share);
}
