/**
 * Getting a photo of a page ready for OCR: the page found and flattened,
 * shadows evened out, and the direction the text runs in.
 */
import { backgroundMap } from '../document-scanner/filters';
import { detectDocument, measureQuad, warpQuad } from '../document-scanner/geometry';

/** Corners closer than this (share of the side) to a straight rectangle mean a scan or screenshot. */
const STRAIGHT = 0.015;

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * The page cut out of a photo and straightened, or the photo itself when no
 * page is found. A rectangle that is already straight is left alone: in a
 * scan or a screenshot it is more likely a box or panel than the page, and
 * cropping to it would lose the text around it.
 */
export function flattenPage(source) {
  const scale = Math.min(1, 1400 / Math.max(source.width, source.height));
  const preview = canvasOf(Math.round(source.width * scale), Math.round(source.height * scale));
  preview.getContext('2d').drawImage(source, 0, 0, preview.width, preview.height);
  const quad = detectDocument(preview);
  if (!quad) return source;
  const straight = Math.abs(quad[0].x - quad[3].x) < STRAIGHT && Math.abs(quad[1].x - quad[2].x) < STRAIGHT
    && Math.abs(quad[0].y - quad[1].y) < STRAIGHT && Math.abs(quad[3].y - quad[2].y) < STRAIGHT;
  if (straight) return source;
  const { width, height } = measureQuad(quad, source.width, source.height);
  const flat = canvasOf(source.width, source.height);
  flat.getContext('2d').drawImage(source, 0, 0);
  return warpQuad(flat, quad, Math.round(width), Math.round(height));
}

/**
 * Grey, with the paper's lighting divided out (shadows and uneven light
 * become white paper), then the darkest and lightest percent stretched to
 * black and white.
 */
export function removeShadows(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = image.data;
  const bg = backgroundMap(canvas);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const paper = 0.299 * bg[i] + 0.587 * bg[i + 1] + 0.114 * bg[i + 2];
    const v = Math.min(255, (lum / Math.max(1, paper)) * 255) | 0;
    d[i] = v;
    histogram[v]++;
  }
  const total = d.length / 4;
  let low = 0;
  let high = 255;
  for (let sum = 0; low < 255 && (sum += histogram[low]) < total * 0.01; low++);
  for (let sum = 0; high > 0 && (sum += histogram[high]) < total * 0.01; high--);
  const range = Math.max(1, high - low);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.min(255, Math.max(0, ((d[i] - low) / range) * 255));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * 0 when the text lines run across the image, 90 when they run up or down
 * (the photo is on its side). Lines of text make the ink count swing from
 * row to row (text, gap, text...) far more than from column to column; on
 * its side, the other way round. Which way up is left to the OCR's
 * confidence.
 */
export function textAxis(source) {
  const scale = Math.min(1, 600 / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const small = canvasOf(w, h);
  const ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  // Without shadows, so a dark corner doesn't pass for a block of text.
  removeShadows(small);
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Uint8Array(w * h);
  let sum = 0;
  for (let p = 0; p < gray.length; p++) {
    gray[p] = 0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
    sum += gray[p];
  }
  // Ink: clearly darker than the image's average.
  const cut = (sum / gray.length) * 0.7;
  const rows = new Float32Array(h);
  const cols = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (gray[y * w + x] < cut) {
        rows[y]++;
        cols[x]++;
      }
    }
  }
  const swing = (profile, length) => {
    let total = 0;
    for (let i = 1; i < profile.length; i++) total += (profile[i] - profile[i - 1]) ** 2;
    return total / (profile.length * length * length);
  };
  return swing(cols, h) > swing(rows, w) * 1.3 ? 90 : 0;
}
