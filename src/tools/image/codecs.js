/**
 * Main-thread side of the image tools: decoding any input, talking to the
 * codec worker, and the formats that need no codec (ICO, BMP).
 */
import { CONVERTED_ACCEPT, needsConversion, toBrowserImage } from '../../components/tool/browserImage';

/** Output formats. `lossy`: has a quality setting; `alpha`: keeps transparency. */
export const FORMATS = {
  jpeg: { label: 'JPG', ext: 'jpg', mime: 'image/jpeg', lossy: true, alpha: false },
  png: { label: 'PNG', ext: 'png', mime: 'image/png', lossy: false, alpha: true },
  webp: { label: 'WebP', ext: 'webp', mime: 'image/webp', lossy: true, alpha: true },
  avif: { label: 'AVIF', ext: 'avif', mime: 'image/avif', lossy: true, alpha: true },
  jxl: { label: 'JPEG XL', ext: 'jxl', mime: 'image/jxl', lossy: true, alpha: true },
  ico: { label: 'ICO', ext: 'ico', mime: 'image/x-icon', lossy: false, alpha: true },
  bmp: { label: 'BMP', ext: 'bmp', mime: 'image/bmp', lossy: false, alpha: false },
};

/** Input type -> output format for "keep the same format". */
export function sameFormat(mime) {
  if (mime === 'image/png' || mime === 'image/gif' || mime === 'image/svg+xml') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/avif') return 'avif';
  if (mime === 'image/jxl') return 'jxl';
  if (mime === 'image/bmp') return 'bmp';
  if (mime === 'image/x-icon' || mime === 'image/vnd.microsoft.icon') return 'ico';
  return 'jpeg';
}

export const INPUT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/bmp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];
export const INPUT_ACCEPT = [...INPUT_TYPES, ...CONVERTED_ACCEPT, '.svg', '.ico'].join(',');

export const isSupportedInput = (file) => INPUT_TYPES.includes(file.type) || needsConversion(file) || /\.(svg|ico)$/i.test(file.name);

/** SVG has no pixel size of its own when it lacks width/height; draw it at this. */
const SVG_FALLBACK = 1024;

async function svgBitmap(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || SVG_FALLBACK;
    const height = image.naturalHeight || SVG_FALLBACK;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(image, 0, 0, width, height);
    const bitmap = await createImageBitmap(canvas);
    releaseCanvas(canvas);
    return bitmap;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Any supported file -> ImageBitmap (EXIF orientation applied). HEIC and JXL go
 * through the shared converter; SVG is rasterized at its own size.
 */
export async function decodeFile(file) {
  if (needsConversion(file)) return createImageBitmap(await toBrowserImage(file));
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) return svgBitmap(file);
  return createImageBitmap(file);
}

/** Frees a canvas's pixel memory now; WebKit otherwise holds it until GC and kills the tab on iPhones. */
export function releaseCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * decodeFile, shrunk so its shorter side is at most `shortSide`. Tools whose
 * output is never larger keep a fraction of the memory (a 24 MP photo is ~100 MB decoded).
 */
export async function decodeFileShrunk(file, shortSide) {
  const bitmap = await decodeFile(file);
  const scale = shortSide / Math.min(bitmap.width, bitmap.height);
  if (scale >= 1) return bitmap;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const small = await createImageBitmap(canvas);
  releaseCanvas(canvas);
  return small;
}

/** Bitmap (optionally cropped/rotated) -> RGBA pixels. */
export function bitmapToImageData(bitmap, { crop, background } = {}) {
  const sx = crop ? Math.round(crop.x * bitmap.width) : 0;
  const sy = crop ? Math.round(crop.y * bitmap.height) : 0;
  const sw = crop ? Math.max(1, Math.round(crop.w * bitmap.width)) : bitmap.width;
  const sh = crop ? Math.max(1, Math.round(crop.h * bitmap.height)) : bitmap.height;
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, sw, sh);
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  const imageData = ctx.getImageData(0, 0, sw, sh);
  releaseCanvas(canvas);
  return imageData;
}

/** Paints `background` behind transparent pixels (for JPG and BMP). */
export function flatten(imageData, background) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    if (a === 1) continue;
    d[i] = d[i] * a + r * (1 - a);
    d[i + 1] = d[i + 1] * a + g * (1 - a);
    d[i + 2] = d[i + 2] * a + b * (1 - a);
    d[i + 3] = 255;
  }
  return imageData;
}

// --- Worker client ------------------------------------------------------------

let worker = null;
let nextId = 0;
let idleTimer = null;
const pending = new Map();
/** WebAssembly memory never shrinks and each codec has its own, so an idle worker is dropped to give it back. */
const IDLE_MS = 2000;

function stopWorker(reason) {
  worker?.terminate();
  worker = null;
  for (const request of pending.values()) request.reject(reason);
  pending.clear();
}

function call(message, transfer) {
  clearTimeout(idleTimer);
  worker ??= (() => {
    const w = new Worker(new URL('./codec.worker.js', import.meta.url), { type: 'module' });
    w.addEventListener('message', ({ data }) => {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) request?.reject(new Error(data.error));
      else request?.resolve(data.result);
      if (!pending.size) idleTimer = setTimeout(() => stopWorker(), IDLE_MS);
    });
    // A worker killed for memory would otherwise leave its jobs waiting forever.
    w.addEventListener('error', () => stopWorker(new Error('The image codec stopped.')));
    return w;
  })();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, ...message }, transfer);
  });
}

/** Copies pixels into a transferable message (the caller keeps its ImageData). */
const pack = (imageData) => {
  const data = new Uint8ClampedArray(imageData.data);
  return { message: { data, width: imageData.width, height: imageData.height }, transfer: [data.buffer] };
};

/** High-quality resampling (Lanczos3 by default) in the worker. */
export async function resizeImageData(imageData, width, height, method = 'lanczos3') {
  if (imageData.width === width && imageData.height === height) return imageData;
  const { message, transfer } = pack(imageData);
  const out = await call({ op: 'resize', image: message, width, height, method }, transfer);
  return new ImageData(new Uint8ClampedArray(out.data.buffer ?? out.data), out.width, out.height);
}

/** JPEG XL file bytes -> ImageData, decoded in the worker. */
export async function decodeJxl(buffer) {
  const out = await call({ op: 'decode-jxl', buffer }, [buffer]);
  return new ImageData(new Uint8ClampedArray(out.data.buffer ?? out.data), out.width, out.height);
}

/**
 * @param {ImageData} imageData
 * @param {keyof FORMATS} format
 * @param {{ quality?: number, lossless?: boolean, speed?: number, icoSizes?: number[] }} options
 * @returns {Promise<Uint8Array>}
 */
export async function encodeImage(imageData, format, options = {}) {
  if (format === 'bmp') return encodeBmp(imageData);
  if (format === 'ico') return encodeIco(imageData, options.icoSizes ?? [16, 32, 48, 256]);
  const { message, transfer } = pack(imageData);
  return new Uint8Array(await call({ op: 'encode', image: message, format, options }, transfer));
}

let webpProbe = null;
/** Whether canvas.toBlob really makes WebP here; Safari quietly returns PNG instead. */
const canvasMakesWebp = () =>
  (webpProbe ??= new Promise((resolve) => {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    probe.toBlob((blob) => resolve(blob?.type === 'image/webp'), 'image/webp');
  }));

/** canvas.toBlob that always returns the asked type: WebP falls back to libwebp in the worker. */
export async function canvasToBlob(canvas, mime, quality) {
  if (mime === 'image/webp' && !(await canvasMakesWebp())) {
    const imageData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return new Blob([await encodeImage(imageData, 'webp', { quality: Math.round((quality ?? 0.8) * 100) })], { type: mime });
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), mime, quality));
}

// --- Formats written here --------------------------------------------------------

/** 32-bit BMP (BITMAPV4 header with an alpha mask), bottom-up rows. */
function encodeBmp({ data, width, height }) {
  const header = 14 + 108;
  const size = header + width * height * 4;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out[0] = 0x42; // B
  out[1] = 0x4d; // M
  view.setUint32(2, size, true);
  view.setUint32(10, header, true);
  view.setUint32(14, 108, true); // BITMAPV4HEADER
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 32, true);
  view.setUint32(30, 3, true); // BI_BITFIELDS
  view.setUint32(34, width * height * 4, true);
  view.setUint32(38, 2835, true); // 72 DPI
  view.setUint32(42, 2835, true);
  view.setUint32(54, 0x00ff0000, true); // R
  view.setUint32(58, 0x0000ff00, true); // G
  view.setUint32(62, 0x000000ff, true); // B
  view.setUint32(66, 0xff000000, true); // A
  view.setUint32(70, 0x73524742, true); // 'sRGB'
  let o = header;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      out[o++] = data[i + 2];
      out[o++] = data[i + 1];
      out[o++] = data[i];
      out[o++] = data[i + 3];
    }
  }
  return out;
}

/**
 * ICO with PNG-compressed entries (supported since Windows Vista and by
 * every browser). Each size is a square, Lanczos-resampled, centred copy.
 */
async function encodeIco(imageData, sizes) {
  const square = Math.max(imageData.width, imageData.height);
  // Pad to a square first, so icons are never squashed.
  const canvas = document.createElement('canvas');
  canvas.width = square;
  canvas.height = square;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.putImageData(imageData, Math.round((square - imageData.width) / 2), Math.round((square - imageData.height) / 2));
  const base = ctx.getImageData(0, 0, square, square);
  releaseCanvas(canvas);

  const images = [];
  for (const size of [...sizes].sort((a, b) => a - b)) {
    const resized = await resizeImageData(base, size, size);
    images.push({ size, bytes: await encodeImage(resized, 'png', { level: 2 }) });
  }
  const headerSize = 6 + 16 * images.length;
  const total = headerSize + images.reduce((sum, image) => sum + image.bytes.length, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, images.length, true);
  let offset = headerSize;
  images.forEach(({ size, bytes }, i) => {
    const e = 6 + i * 16;
    out[e] = size >= 256 ? 0 : size; // 0 means 256
    out[e + 1] = size >= 256 ? 0 : size;
    view.setUint16(e + 4, 1, true); // planes
    view.setUint16(e + 6, 32, true); // bits per pixel
    view.setUint32(e + 8, bytes.length, true);
    view.setUint32(e + 12, offset, true);
    out.set(bytes, offset);
    offset += bytes.length;
  });
  return out;
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
