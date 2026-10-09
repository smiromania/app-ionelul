/**
 * Turns the model's raw mask into the final image: edge refinements, a new
 * background, cropping, scaling and encoding. Pure canvas work on the main
 * thread; the preview runs it at reduced size, the download at full size.
 */

import { blurCanvas } from '../image/blur';

export const DEFAULT_EDGES = { threshold: 50, softness: 100, grow: 0, feather: 0 };

/** Alpha levels at or below this count as "background" for crop-to-subject. */
const CROP_ALPHA_FLOOR = 8;

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Frees canvas backing stores now. WebKit otherwise holds them until GC, and on
 * iOS that pushes the tab over its memory limit (the page silently reloads).
 */
export function release(...canvases) {
  for (const canvas of canvases) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Draws any image source at the given size onto a fresh canvas. */
export function rasterize(source, width, height) {
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').drawImage(source, 0, 0, width, height);
  return canvas;
}

/** Resamples a single-channel mask to another size. */
export function resizeMask(mask, width, height, toWidth, toHeight) {
  if (width === toWidth && height === toHeight) return mask;
  const src = createCanvas(width, height);
  const image = new ImageData(width, height);
  for (let i = 0; i < mask.length; i++) {
    const p = i * 4;
    image.data[p] = image.data[p + 1] = image.data[p + 2] = mask[i];
    image.data[p + 3] = 255;
  }
  src.getContext('2d').putImageData(image, 0, 0);

  const dst = rasterize(src, toWidth, toHeight);
  const pixels = dst.getContext('2d').getImageData(0, 0, toWidth, toHeight).data;
  release(src, dst);
  const out = new Uint8Array(toWidth * toHeight);
  for (let i = 0; i < out.length; i++) out[i] = pixels[i * 4];
  return out;
}

/**
 * Threshold + softness as one ramp: alpha rises from 0 to 255 across a band of
 * width `softness`% centred on `threshold`%. The defaults (50 / 100) reproduce
 * the model's own soft mask exactly; softness 0 gives a hard cut.
 */
function applyRamp(mask, threshold, softness) {
  const centre = (threshold / 100) * 255;
  const width = Math.max(1, (softness / 100) * 255);
  const low = centre - width / 2;
  const out = new Uint8ClampedArray(mask.length);
  for (let i = 0; i < mask.length; i++) {
    out[i] = ((mask[i] - low) / width) * 255;
  }
  return out;
}

/**
 * One pass of a max (dilate) or min (erode) filter along rows or columns,
 * using van Herk/Gil-Werman so the cost doesn't grow with the radius.
 */
function morphPass(data, width, height, radius, dilate, horizontal) {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const step = horizontal ? 1 : width;
  const window = 2 * radius + 1;
  const padded = length + 2 * radius;
  const identity = dilate ? 0 : 255;
  const op = dilate ? Math.max : Math.min;
  const g = new Uint8Array(padded);
  const h = new Uint8Array(padded);
  const line = new Uint8Array(padded);
  const out = new Uint8ClampedArray(data.length);

  for (let l = 0; l < lines; l++) {
    const start = horizontal ? l * width : l;
    line.fill(identity);
    for (let i = 0; i < length; i++) line[i + radius] = data[start + i * step];

    for (let i = 0; i < padded; i++) {
      g[i] = i % window === 0 ? line[i] : op(g[i - 1], line[i]);
    }
    for (let i = padded - 1; i >= 0; i--) {
      h[i] = i === padded - 1 || (i + 1) % window === 0 ? line[i] : op(h[i + 1], line[i]);
    }
    for (let i = 0; i < length; i++) {
      out[start + i * step] = op(h[i], g[i + 2 * radius]);
    }
  }
  return out;
}

function morph(alpha, width, height, radius, dilate) {
  if (radius < 1) return alpha;
  const rows = morphPass(alpha, width, height, radius, dilate, true);
  return morphPass(rows, width, height, radius, dilate, false);
}

function blurAlpha(alpha, width, height, radius) {
  if (radius <= 0) return alpha;
  const image = new ImageData(width, height);
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
  const src = createCanvas(width, height);
  src.getContext('2d').putImageData(image, 0, 0);

  const dst = blurCanvas(src, radius);
  const pixels = dst.getContext('2d').getImageData(0, 0, width, height).data;
  release(src, dst);
  const out = new Uint8ClampedArray(alpha.length);
  for (let i = 0; i < out.length; i++) out[i] = pixels[i * 4 + 3];
  return out;
}

/**
 * The final alpha channel. `scale` converts the pixel-based settings (grow,
 * feather) when working on a downscaled preview, so it matches the download.
 */
export function refineAlpha(mask, width, height, edges, scale = 1) {
  let alpha = applyRamp(mask, edges.threshold, edges.softness);
  const radius = Math.round(Math.abs(edges.grow) * scale);
  alpha = morph(alpha, width, height, radius, edges.grow > 0);
  return blurAlpha(alpha, width, height, edges.feather * scale);
}

/** Alpha channel of `canvas`, scaled to width x height. */
function canvasAlpha(canvas, width, height) {
  const scaled = rasterize(canvas, width, height);
  const pixels = scaled.getContext('2d').getImageData(0, 0, width, height).data;
  release(scaled);
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0; i < out.length; i++) out[i] = pixels[i * 4 + 3];
  return out;
}

/**
 * Brush touch-ups on top of the refined alpha. `paint.keep` and `paint.drop`
 * are canvases (any size) whose alpha marks restored and erased areas.
 */
export function applyPaint(alpha, width, height, paint) {
  if (!paint) return alpha;
  const keep = canvasAlpha(paint.keep, width, height);
  const drop = canvasAlpha(paint.drop, width, height);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = Math.min(Math.max(alpha[i], keep[i]), 255 - drop[i]);
  }
  return alpha;
}

/** Tight bounding box of the visible subject, or null if nothing is left. */
export function subjectBounds(alpha, width, height) {
  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (alpha[row + x] > CROP_ALPHA_FLOOR) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
  }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

export const DEFAULT_EFFECTS = {
  shadow: { on: false, blur: 20, x: 0, y: 12, opacity: 40, color: '#000000' },
  outline: { on: false, width: 12, color: '#ffffff' },
};

/** A canvas holding `color` wherever `alpha` is set. */
function silhouette(alpha, width, height, color) {
  const image = new ImageData(width, height);
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.putImageData(image, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

/** Draws `image` over the whole canvas, cropped to fill it. */
function drawCover(ctx, image, width, height) {
  const k = Math.max(width / image.width, height / image.height);
  const w = image.width * k;
  const h = image.height * k;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

function paintBackground(ctx, source, width, height, background, scale) {
  if (background.type === 'color') {
    ctx.fillStyle = background.color;
    ctx.fillRect(0, 0, width, height);
  } else if (background.type === 'gradient') {
    const angle = (background.angle * Math.PI) / 180;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const half = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
    const gradient = ctx.createLinearGradient(
      width / 2 - dx * half,
      height / 2 - dy * half,
      width / 2 + dx * half,
      height / 2 + dy * half,
    );
    gradient.addColorStop(0, background.color);
    gradient.addColorStop(1, background.color2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  } else if (background.type === 'image' && background.image) {
    drawCover(ctx, background.image, width, height);
  } else if (background.type === 'blur') {
    const sized = createCanvas(width, height);
    sized.getContext('2d').drawImage(source, 0, 0, width, height);
    const blurred = blurCanvas(sized, background.blur * scale);
    ctx.drawImage(blurred, 0, 0);
    release(sized, blurred);
  }
}

/**
 * Subject cut out of `source` (a canvas at width x height) and drawn over the
 * chosen background, with an optional sticker outline and drop shadow.
 *
 * @param {{ type: 'transparent' | 'color' | 'gradient' | 'image' | 'blur', color: string, color2: string, angle: number, image: CanvasImageSource | null, blur: number }} background
 * @param {typeof DEFAULT_EFFECTS} [effects]
 */
export function compose(source, alpha, width, height, background, scale = 1, effects = DEFAULT_EFFECTS) {
  const cutout = createCanvas(width, height);
  const cutCtx = cutout.getContext('2d');
  cutCtx.drawImage(source, 0, 0);
  const image = cutCtx.getImageData(0, 0, width, height);
  for (let i = 0; i < alpha.length; i++) {
    const p = i * 4 + 3;
    image.data[p] = (image.data[p] * alpha[i]) / 255;
  }
  cutCtx.putImageData(image, 0, 0);

  const { shadow, outline } = effects;
  const plain = background.type === 'transparent' || (background.type === 'image' && !background.image);
  if (plain && !shadow.on && !outline.on) return cutout;

  const out = createCanvas(width, height);
  const ctx = out.getContext('2d');
  paintBackground(ctx, source, width, height, background, scale);

  // The shadow follows the outline when there is one, so a sticker casts its whole shape.
  let shape = alpha;
  let ring = null;
  if (outline.on) {
    shape = morph(alpha, width, height, Math.max(1, Math.round(outline.width * scale)), true);
    ring = silhouette(shape, width, height, outline.color);
  }
  if (shadow.on) {
    const dark = silhouette(shape, width, height, shadow.color);
    const soft = blurCanvas(dark, shadow.blur * scale);
    ctx.globalAlpha = shadow.opacity / 100;
    ctx.drawImage(soft, shadow.x * scale, shadow.y * scale);
    ctx.globalAlpha = 1;
    release(dark, soft);
  }
  if (ring) {
    ctx.drawImage(ring, 0, 0);
    release(ring);
  }
  ctx.drawImage(cutout, 0, 0);
  release(cutout);
  return out;
}

export const FORMATS = {
  png: { mime: 'image/png', ext: 'png', lossy: false, alpha: true },
  webp: { mime: 'image/webp', ext: 'webp', lossy: true, alpha: true },
  avif: { mime: 'image/avif', ext: 'avif', lossy: true, alpha: true },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', lossy: true, alpha: false },
};

/**
 * Formats this browser can actually encode. canvas.toBlob silently falls back
 * to PNG for unknown types, so each one is tried on a 1x1 canvas.
 */
export async function supportedFormats() {
  const probe = createCanvas(1, 1);
  const results = await Promise.all(
    Object.entries(FORMATS).map(
      ([key, { mime }]) =>
        new Promise((resolve) => {
          probe.toBlob((blob) => resolve(blob?.type === mime ? key : null), mime);
        }),
    ),
  );
  return results.filter(Boolean);
}

/**
 * Full-resolution export.
 *
 * @param {object} job
 * @param {HTMLCanvasElement} job.source  Original image at full size.
 * @param {Uint8Array} job.mask           Raw model mask at full size.
 * @param {object} job.edges
 * @param {{ keep: HTMLCanvasElement, drop: HTMLCanvasElement } | null} job.paint  Brush touch-ups.
 * @param {object} job.background
 * @param {typeof DEFAULT_EFFECTS} job.effects
 * @param {keyof FORMATS} job.format
 * @param {number} job.quality            0-100, lossy formats only.
 * @param {number} job.size               Output scale in percent.
 * @param {boolean} job.crop
 * @returns {Promise<Blob>}
 */
export async function exportImage({ source, mask, edges, paint, background, effects, format, quality, size, crop }) {
  const { width, height } = source;
  const alpha = applyPaint(refineAlpha(mask, width, height, edges), width, height, paint);
  const { mime, alpha: keepsAlpha } = FORMATS[format];
  // Formats without transparency get white rather than black behind the subject.
  const bg =
    !keepsAlpha && (background.type === 'transparent' || (background.type === 'image' && !background.image))
      ? { type: 'color', color: '#ffffff' }
      : background;
  let canvas = compose(source, alpha, width, height, bg, 1, effects);

  const bounds = crop ? subjectBounds(alpha, width, height) : null;
  if (bounds && effects.outline.on) {
    // Keep the outline inside the crop.
    const pad = effects.outline.width;
    const x = Math.max(0, bounds.x - pad);
    const y = Math.max(0, bounds.y - pad);
    bounds.width = Math.min(width - x, bounds.width + bounds.x - x + pad);
    bounds.height = Math.min(height - y, bounds.height + bounds.y - y + pad);
    bounds.x = x;
    bounds.y = y;
  }
  const region = bounds ?? { x: 0, y: 0, width, height };
  const scale = size / 100;
  const outWidth = Math.max(1, Math.round(region.width * scale));
  const outHeight = Math.max(1, Math.round(region.height * scale));

  if (bounds || scale !== 1) {
    const resized = createCanvas(outWidth, outHeight);
    const ctx = resized.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, region.x, region.y, region.width, region.height, 0, 0, outWidth, outHeight);
    release(canvas);
    canvas = resized;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        release(canvas);
        if (blob) resolve(blob);
        else reject(new Error('Encoding failed'));
      },
      mime,
      FORMATS[format].lossy ? quality / 100 : undefined,
    );
  });
}
