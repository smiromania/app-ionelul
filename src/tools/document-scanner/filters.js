/**
 * The look of the scan: clean-up (shadow removal, tone, sharpening, colour
 * mode) followed by optional effects that imitate a flatbed scanner or a
 * photocopier (bed showing around a slightly tilted page, lid shadow,
 * optical softness, grain).
 *
 * Pixel-sized effects are specified for a 200 DPI A4 page and scaled by
 * `scale`, so the small preview and the full-size export look the same.
 */

/** Width of an A4 page at 200 DPI: the reference size for `scale`. */
export const REFERENCE_WIDTH = 1654;

export const DEFAULT_SETTINGS = {
  mode: 'color', // color | gray | bw
  whiten: 0, // shadow removal / paper whitening, 0-100
  brightness: 0, // -50..50
  contrast: 0, // -50..50
  sharpen: 0, // 0-100
  threshold: 50, // black & white cut-off, 0-100
  grain: 0, // 0-100
  tilt: 0, // degrees, -3..3
  shadow: 0, // scanner lid / edge shadow, 0-100
  softness: 0, // optical blur, 0-100
  paper: 'white', // white | warm | gray
};

export const PRESETS = {
  original: { ...DEFAULT_SETTINGS },
  enhanced: { ...DEFAULT_SETTINGS, whiten: 75, contrast: 15, sharpen: 30 },
  grayscale: { ...DEFAULT_SETTINGS, mode: 'gray', whiten: 75, contrast: 20, sharpen: 25 },
  bw: { ...DEFAULT_SETTINGS, mode: 'bw', whiten: 90, threshold: 55, sharpen: 20 },
  scanned: {
    ...DEFAULT_SETTINGS,
    mode: 'gray',
    whiten: 85,
    contrast: 18,
    sharpen: 10,
    grain: 18,
    tilt: 0.7,
    shadow: 40,
    softness: 15,
    paper: 'warm',
  },
  photocopy: {
    ...DEFAULT_SETTINGS,
    mode: 'bw',
    whiten: 95,
    threshold: 52,
    grain: 35,
    tilt: -0.5,
    shadow: 55,
    softness: 25,
    paper: 'gray',
  },
};

const PAPER_TINT = {
  white: [255, 255, 255],
  warm: [255, 249, 236],
  gray: [238, 238, 234],
};

/** Colour of the scanner bed that shows around a tilted page. */
const BED_COLOR = '#d9dad6';

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Lighting estimate: the page shrunk, dilated (so dark text drops out) and
 * blurred, then stretched back. Dividing by it flattens shadows and turns
 * the paper white while keeping ink dark.
 */
function backgroundMap(canvas) {
  const { width, height } = canvas;
  const sw = Math.max(8, Math.round(width / 24));
  const sh = Math.max(8, Math.round(height / 24));
  const small = createCanvas(sw, sh);
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0, sw, sh);
  const img = sctx.getImageData(0, 0, sw, sh);

  const radius = 2;
  const src = new Uint8ClampedArray(img.data);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const o = (y * sw + x) * 4;
      for (let k = 0; k < 3; k++) {
        let max = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const yy = Math.min(sh - 1, Math.max(0, y + dy));
          for (let dx = -radius; dx <= radius; dx++) {
            const xx = Math.min(sw - 1, Math.max(0, x + dx));
            max = Math.max(max, src[(yy * sw + xx) * 4 + k]);
          }
        }
        img.data[o + k] = max;
      }
    }
  }
  sctx.putImageData(img, 0, 0);

  const blurred = createCanvas(sw, sh);
  const bctx = blurred.getContext('2d');
  bctx.filter = 'blur(2px)';
  bctx.drawImage(small, 0, 0);

  const full = createCanvas(width, height);
  const fctx = full.getContext('2d', { willReadFrequently: true });
  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(blurred, 0, 0, width, height);
  return fctx.getImageData(0, 0, width, height).data;
}

function contrastLut(brightness, contrast) {
  // Classic contrast curve, with `contrast` mapped to -128..128.
  const c = (contrast / 50) * 128;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = factor * (i - 128) + 128 + brightness * 2.55;
  return lut;
}

/** Deterministic noise, so the preview doesn't shimmer as sliders move. */
function random(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

/**
 * Applies `settings` to a flattened page and returns a new canvas.
 *
 * @param {HTMLCanvasElement} page
 * @param {typeof DEFAULT_SETTINGS} s
 * @param {number} scale  page width / REFERENCE_WIDTH
 */
export function renderScan(page, s, scale = page.width / REFERENCE_WIDTH) {
  const { width, height } = page;
  const work = createCanvas(width, height);
  const ctx = work.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(page, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;

  // 1. Shadow removal / paper whitening.
  if (s.whiten > 0) {
    const bg = backgroundMap(page);
    const k = s.whiten / 100;
    for (let i = 0; i < d.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const flat = Math.min(255, (d[i + c] * 255) / Math.max(bg[i + c], 1));
        d[i + c] += (flat - d[i + c]) * k;
      }
    }
  }

  // 2. Colour mode and tone.
  const lut = contrastLut(s.brightness, s.contrast);
  const gray = s.mode !== 'color';
  for (let i = 0; i < d.length; i += 4) {
    if (gray) {
      const l = lut[(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0];
      d[i] = d[i + 1] = d[i + 2] = l;
    } else {
      d[i] = lut[d[i]];
      d[i + 1] = lut[d[i + 1]];
      d[i + 2] = lut[d[i + 2]];
    }
  }
  ctx.putImageData(image, 0, 0);

  // 3. Sharpening (unsharp mask).
  if (s.sharpen > 0) {
    const blurred = createCanvas(width, height);
    const bctx = blurred.getContext('2d', { willReadFrequently: true });
    bctx.filter = `blur(${Math.max(0.6, 1.2 * scale)}px)`;
    bctx.drawImage(work, 0, 0);
    const b = bctx.getImageData(0, 0, width, height).data;
    const amount = (s.sharpen / 100) * 1.6;
    for (let i = 0; i < d.length; i += 4) {
      for (let c = 0; c < 3; c++) d[i + c] += (d[i + c] - b[i + c]) * amount;
    }
  }

  // 4. Black & white: a narrow ramp rather than a hard step keeps text edges smooth.
  if (s.mode === 'bw') {
    const t = (s.threshold / 100) * 255;
    for (let i = 0; i < d.length; i += 4) {
      const v = ((d[i] - t) / 24) * 255 + 128;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }

  // 5. Paper tone (multiply).
  const tint = PAPER_TINT[s.paper] ?? PAPER_TINT.white;
  if (s.paper !== 'white') {
    for (let i = 0; i < d.length; i += 4) {
      for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] * tint[c]) / 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // 6. Scanner effects, composited onto a fresh canvas.
  const out = createCanvas(width, height);
  const octx = out.getContext('2d', { willReadFrequently: true });
  octx.fillStyle = s.tilt ? BED_COLOR : `rgb(${tint.join(',')})`;
  octx.fillRect(0, 0, width, height);
  octx.save();
  if (s.softness > 0) octx.filter = `blur(${(s.softness / 100) * 1.4 * scale}px)`;
  if (s.tilt) {
    // Shrink just enough that the rotated page still fits, like a page lying
    // slightly askew on the glass with the bed visible around it.
    const angle = (s.tilt * Math.PI) / 180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const fit = Math.min(width / (width * cos + height * sin), height / (width * sin + height * cos));
    octx.translate(width / 2, height / 2);
    octx.rotate(angle);
    octx.scale(fit * 0.985, fit * 0.985);
    octx.drawImage(work, -width / 2, -height / 2);
  } else {
    octx.drawImage(work, 0, 0);
  }
  octx.restore();

  if (s.shadow > 0) {
    const k = s.shadow / 100;
    octx.save();
    octx.globalCompositeOperation = 'multiply';
    // Lid shadow along the left edge, a softer one along the top.
    const left = octx.createLinearGradient(0, 0, width * 0.07, 0);
    left.addColorStop(0, `rgba(0,0,0,${0.45 * k})`);
    left.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = left;
    octx.fillRect(0, 0, width * 0.07, height);
    const top = octx.createLinearGradient(0, 0, 0, height * 0.035);
    top.addColorStop(0, `rgba(0,0,0,${0.25 * k})`);
    top.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = top;
    octx.fillRect(0, 0, width, height * 0.035);
    // Uneven illumination falling off towards the corners.
    const vignette = octx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.35,
      width / 2,
      height / 2,
      Math.hypot(width, height) * 0.6,
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, `rgba(0,0,0,${0.16 * k})`);
    octx.fillStyle = vignette;
    octx.fillRect(0, 0, width, height);
    octx.restore();
  }

  if (s.grain > 0) {
    const grain = octx.getImageData(0, 0, width, height);
    const g = grain.data;
    const amp = (s.grain / 100) * 42;
    const next = random(width * 7919 + height);
    for (let i = 0; i < g.length; i += 4) {
      const n = (next() + next() - 1) * amp;
      if (gray) {
        g[i] += n;
        g[i + 1] += n;
        g[i + 2] += n;
      } else {
        g[i] += n;
        g[i + 1] += n * 0.9;
        g[i + 2] += n * 1.1;
      }
    }
    octx.putImageData(grain, 0, 0);
  }

  return out;
}
