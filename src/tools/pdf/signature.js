/**
 * Signature images: typed in a handwriting font, drawn, or uploaded. All end
 * up as a tightly cropped PNG with a transparent background.
 */
import latinExtUrl from '@fontsource/dancing-script/files/dancing-script-latin-ext-400-normal.woff2?url';
import latinUrl from '@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff2?url';
import { backgroundMap } from '../document-scanner/filters';

export const SCRIPT_FONT = 'Signature Script';

let fontPromise = null;
/** Dancing Script (OFL-1.1), latin + latin-ext so Romanian names render. */
export function loadScriptFont() {
  fontPromise ??= Promise.all(
    [
      [latinUrl, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122'],
      [latinExtUrl, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+2C60-2C7F,U+A720-A7FF'],
    ].map(async ([url, unicodeRange]) => {
      const face = new FontFace(SCRIPT_FONT, `url(${url})`, { unicodeRange });
      document.fonts.add(await face.load());
    }),
  );
  return fontPromise;
}

/** Crops to the non-transparent pixels, keeping a small margin. */
export function trimCanvas(canvas, padding = 6) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
  }
  if (right < 0) return null;
  const x = Math.max(0, left - padding);
  const y = Math.max(0, top - padding);
  const w = Math.min(width, right + padding + 1) - x;
  const h = Math.min(height, bottom + padding + 1) - y;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  out.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
  return out;
}

/**
 * Turns the paper transparent, for photos or scans of a signature on paper.
 * The paper's lighting is estimated first (as the document scanner does) and
 * divided out, so shadows and tinted paper count as paper; what is clearly
 * darker than its own surroundings is ink. The cut-off adapts to the photo's
 * noise, and the ink keeps its colour without the paper's tint.
 */
export function removeLightBackground(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  // Finer than for a page: a signature's strokes are few and thin, and a
  // phone's shadow edge across the paper must not read as ink.
  const bg = backgroundMap(canvas, Math.max(6, Math.round(Math.max(canvas.width, canvas.height) / 120)));
  const n = d.length / 4;
  const lum = (a, i) => 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];

  // How much darker each pixel is than the paper around it, 0 (paper) to 1.
  const darkness = new Float32Array(n);
  const histogram = new Uint32Array(101);
  for (let p = 0; p < n; p++) {
    const v = Math.max(0, 1 - lum(d, p * 4) / Math.max(1, lum(bg, p * 4)));
    darkness[p] = v;
    histogram[Math.min(100, Math.round(v * 100))]++;
  }
  // Ink rarely covers a tenth of the photo, so the 90th percentile is paper
  // grain and noise; the edge starts just above it.
  let seen = 0;
  let noise = 0;
  while (noise < 100 && (seen += histogram[noise]) < n * 0.9) noise++;
  const start = Math.max(0.06, noise / 100 + 0.04);
  const end = start + 0.12;

  const { width, height } = canvas;
  const alpha = new Float32Array(n);
  for (let p = 0; p < n; p++) alpha[p] = Math.min(1, Math.max(0, (darkness[p] - start) / (end - start)));

  for (let p = 0; p < n; p++) {
    const i = p * 4;
    let keep = alpha[p];
    if (keep > 0) {
      // Grain left by noise is speckled; a pen stroke has inked neighbours.
      const x = p % width;
      const y = (p - x) / width;
      let around = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx));
          const yy = Math.min(height - 1, Math.max(0, y + dy));
          around += alpha[yy * width + xx];
        }
      }
      keep *= Math.min(1, around / 4.5);
    }
    for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, (d[i + k] / Math.max(1, bg[i + k])) * 255);
    d[i + 3] = Math.round(d[i + 3] * keep);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Renders `text` in the handwriting font. */
export async function typedSignature(text, color) {
  await loadScriptFont();
  const size = 120;
  const font = `${size}px "${SCRIPT_FONT}"`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const width = Math.ceil(probe.measureText(text).width) + size;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = size * 2;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size / 2, size);
  return trimCanvas(canvas);
}

/** Uploaded image -> canvas (max 1200 px), optionally without its paper background. */
export async function uploadedSignature(file, removeBackground) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  if (removeBackground) removeLightBackground(canvas);
  return trimCanvas(canvas) ?? canvas;
}

export async function canvasToPng(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
