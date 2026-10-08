/**
 * Signature images: typed in a handwriting font, drawn, or uploaded. All end
 * up as a tightly cropped PNG with a transparent background.
 */
import latinExtUrl from '@fontsource/dancing-script/files/dancing-script-latin-ext-400-normal.woff2?url';
import latinUrl from '@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff2?url';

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

/** Turns light pixels transparent, for photos or scans of a signature on paper. */
export function removeLightBackground(canvas, threshold = 200) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const lightness = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // Soft edge between threshold-40 (opaque) and threshold (transparent).
    const alpha = Math.min(1, Math.max(0, (threshold - lightness) / 40));
    d[i + 3] = Math.round(d[i + 3] * alpha);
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
