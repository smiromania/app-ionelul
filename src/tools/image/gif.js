/** Draws `source` into a width x height frame, cropped to fill or fitted on `background`. */
export function makeFrame(source, width, height, fit, background) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  const sw = source.videoWidth || source.width;
  const sh = source.videoHeight || source.height;
  const k = fit === 'cover' ? Math.max(width / sw, height / sh) : Math.min(width / sw, height / sh);
  const w = sw * k;
  const h = sh * k;
  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
  return canvas;
}

/**
 * Encodes canvases (all the same size) as an animated GIF.
 *
 * @param {HTMLCanvasElement[]} frames
 * @param {{ delay: number, loop: boolean, onProgress?: (done: number) => void }} options  delay in ms
 * @returns {Promise<Blob>}
 */
export async function encodeGif(frames, { delay, loop, onProgress }) {
  // Loaded on demand: it is only needed here, and the prerender can't import its CommonJS build.
  const { GIFEncoder, applyPalette, quantize } = await import('gifenc');
  const gif = GIFEncoder();
  for (const [i, frame] of frames.entries()) {
    const { data, width, height } = frame.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, frame.width, frame.height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay, repeat: loop ? 0 : -1 });
    onProgress?.(i + 1);
    // Let the page paint between frames.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
