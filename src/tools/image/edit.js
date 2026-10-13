/**
 * Photo editing on a canvas: quarter-turn rotation, flips, crop, light and
 * colour adjustments, sharpening, one-tap filters and a vignette. The preview and the
 * download run the same function, at different sizes.
 */

import { blurCanvas } from './blur';
import { sharpenCanvas, sharpenRadius } from './sharpen';

export const DEFAULT_EDIT = {
  turns: 0, // quarter turns clockwise
  flipX: false,
  flipY: false,
  crop: null, // { x, y, w, h } as fractions of the rotated image
  brightness: 0, // -100..100
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0, // 0..100
  vignette: 0, // 0..100
  sharpen: 0, // 0..100
  filter: 'none',
};

export const FILTERS = ['none', 'mono', 'sepia', 'vivid', 'warm', 'cool', 'vintage', 'noir', 'sketch'];

/** Per-filter overrides added on top of the manual sliders. */
const FILTER_LOOK = {
  none: {},
  mono: { gray: 1 },
  sepia: { sepia: 1 },
  vivid: { saturation: 35, contrast: 15 },
  warm: { warmth: 35, saturation: 10 },
  cool: { warmth: -35, saturation: 5 },
  vintage: { sepia: 0.55, fade: 25, contrast: -10, vignette: 35 },
  noir: { gray: 1, contrast: 45, brightness: -8, vignette: 30 },
  sketch: { sketch: true },
};

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Size of the image after rotation (before cropping). */
export function rotatedSize(width, height, turns) {
  return turns % 2 ? { width: height, height: width } : { width, height };
}

/** The source turned and flipped, scaled by `scale`. */
function transform(source, edit, scale) {
  const { width, height } = rotatedSize(source.width, source.height, edit.turns);
  const canvas = makeCanvas(width * scale, height * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((edit.turns * Math.PI) / 2);
  ctx.scale(edit.flipX ? -1 : 1, edit.flipY ? -1 : 1);
  ctx.drawImage(source, (-source.width * scale) / 2, (-source.height * scale) / 2, source.width * scale, source.height * scale);
  return canvas;
}

/** The transformed image without crop or colour, for the crop editor to draw over. */
export function renderUncropped(source, edit, maxSide) {
  const { width, height } = rotatedSize(source.width, source.height, edit.turns);
  return transform(source, edit, Math.min(1, maxSide / Math.max(width, height)));
}

function sketch(canvas) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  const gray = new Uint8ClampedArray(width * height);
  const inverted = ctx.createImageData(width, height);
  for (let i = 0; i < gray.length; i++) {
    const g = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    gray[i] = g;
    inverted.data[i * 4] = inverted.data[i * 4 + 1] = inverted.data[i * 4 + 2] = 255 - g;
    inverted.data[i * 4 + 3] = 255;
  }
  const layer = makeCanvas(width, height);
  layer.getContext('2d').putImageData(inverted, 0, 0);
  const blurred = blurCanvas(layer, Math.max(2, Math.min(width, height) / 90));
  const b = blurred.getContext('2d').getImageData(0, 0, width, height).data;
  // Colour dodge of the gray image by the blurred negative gives pencil lines.
  for (let i = 0; i < gray.length; i++) {
    const v = Math.min(255, (gray[i] * 255) / Math.max(1, 255 - b[i * 4]));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
  }
  ctx.putImageData(image, 0, 0);
}

function adjust(canvas, look) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  const bright = (look.brightness / 100) * 255;
  const contrast = 1 + look.contrast / 100;
  const sat = 1 + look.saturation / 100;
  const warm = (look.warmth / 100) * 40;
  const fade = (look.fade / 100) * 60;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];
    if (look.gray || look.sepia) {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      if (look.gray) {
        r = g = b = y;
      } else {
        const t = look.sepia;
        r += (Math.min(255, y * 1.07 + 24) - r) * t;
        g += (Math.min(255, y * 0.86 + 12) - g) * t;
        b += (Math.min(255, y * 0.62) - b) * t;
      }
    }
    if (sat !== 1) {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      r = y + (r - y) * sat;
      g = y + (g - y) * sat;
      b = y + (b - y) * sat;
    }
    r += warm + bright;
    g += bright + warm * 0.15;
    b += bright - warm;
    if (contrast !== 1) {
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
    }
    if (fade) {
      r = r * (1 - fade / 255) + fade;
      g = g * (1 - fade / 255) + fade;
      b = b * (1 - fade / 255) + fade;
    }
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  ctx.putImageData(image, 0, 0);
}

function vignette(canvas, amount) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.hypot(width, height) / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
  gradient.addColorStop(1, `rgba(0, 0, 0, ${(amount / 100) * 0.85})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Applies every edit to `source` (an ImageBitmap or canvas) and returns a new
 * canvas whose longest side is at most `maxSide`.
 */
export function renderEdit(source, edit, maxSide = Infinity) {
  const rotated = rotatedSize(source.width, source.height, edit.turns);
  const crop = edit.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const cropW = rotated.width * crop.w;
  const cropH = rotated.height * crop.h;
  const scale = Math.min(1, maxSide / Math.max(cropW, cropH));

  const full = transform(source, edit, scale);
  const canvas = makeCanvas(cropW * scale, cropH * scale);
  canvas.getContext('2d').drawImage(full, full.width * crop.x, full.height * crop.y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  full.width = 0;
  full.height = 0;
  sharpenCanvas(canvas, edit.sharpen, sharpenRadius(canvas.width, canvas.height));

  const look = FILTER_LOOK[edit.filter] ?? {};
  if (look.sketch) {
    sketch(canvas);
  } else {
    adjust(canvas, {
      brightness: edit.brightness + (look.brightness ?? 0),
      contrast: edit.contrast + (look.contrast ?? 0),
      saturation: edit.saturation + (look.saturation ?? 0),
      warmth: edit.warmth + (look.warmth ?? 0),
      fade: Math.min(100, edit.fade + (look.fade ?? 0)),
      gray: look.gray ?? 0,
      sepia: look.sepia ?? 0,
    });
  }
  const dark = Math.min(100, edit.vignette + (look.vignette ?? 0));
  if (dark > 0) vignette(canvas, dark);
  return canvas;
}

/** True when nothing differs from the original. */
export function isUnchanged(edit) {
  return JSON.stringify(edit) === JSON.stringify(DEFAULT_EDIT);
}
