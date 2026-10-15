/**
 * Image decoding, encoding and resizing in Node with the same Squoosh codecs
 * (jSquash) the web app runs in a worker. Each codec's WebAssembly is
 * compiled from its package on first use.
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

if (!globalThis.ImageData) {
  globalThis.ImageData = class ImageData {
    constructor(data, width, height) {
      this.data = data;
      this.width = width;
      this.height = height ?? data.length / 4 / width;
    }
  };
}

const wasm = async (file) => WebAssembly.compile(await readFile(require.resolve(file)));

const CODECS = {
  'jpeg-dec': ['@jsquash/jpeg/decode.js', '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm'],
  'png-dec': ['@jsquash/png/decode.js', '@jsquash/png/codec/pkg/squoosh_png_bg.wasm'],
  'webp-dec': ['@jsquash/webp/decode.js', '@jsquash/webp/codec/dec/webp_dec.wasm'],
  'avif-dec': ['@jsquash/avif/decode.js', '@jsquash/avif/codec/dec/avif_dec.wasm'],
  'jxl-dec': ['@jsquash/jxl/decode.js', '@jsquash/jxl/codec/dec/jxl_dec.wasm'],
  'jpeg-enc': ['@jsquash/jpeg/encode.js', '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm'],
  'png-enc': ['@jsquash/oxipng/optimise.js', '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm'],
  'webp-enc': ['@jsquash/webp/encode.js', '@jsquash/webp/codec/enc/webp_enc_simd.wasm'],
  'avif-enc': ['@jsquash/avif/encode.js', '@jsquash/avif/codec/enc/avif_enc.wasm'],
  'jxl-enc': ['@jsquash/jxl/encode.js', '@jsquash/jxl/codec/enc/jxl_enc.wasm'],
};
const loaded = {};

function codec(name) {
  loaded[name] ??= (async () => {
    const [entry, file] = CODECS[name];
    const module = await import(entry);
    await module.init(await wasm(file));
    return module.default;
  })();
  return loaded[name];
}

let resizer;
function getResizer() {
  resizer ??= (async () => {
    const module = await import('@jsquash/resize');
    await module.initResize(await wasm('@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm'));
    return module.default;
  })();
  return resizer;
}

/** 'jpeg' | 'png' | 'webp' | 'avif' | 'jxl' | 'gif' | 'bmp' | null, from the file's first bytes. */
export function sniff(bytes) {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'webp';
  if (String.fromCharCode(...b.subarray(4, 12)).match(/^ftyp(avif|avis|mif1)/)) return 'avif';
  // JPEG XL: a bare codestream, or the ISOBMFF container with its 'JXL ' box.
  if ((b[0] === 0xff && b[1] === 0x0a) || String.fromCharCode(...b.subarray(4, 8)) === 'JXL ') return 'jxl';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  return null;
}

export const DECODABLE = ['jpeg', 'png', 'webp', 'avif', 'jxl'];
export const ENCODABLE = ['jpeg', 'png', 'webp', 'avif', 'jxl'];

/** Pixels of a JPEG, PNG, WebP, AVIF or JPEG XL file. */
export async function decode(bytes) {
  const type = sniff(bytes);
  if (!DECODABLE.includes(type)) throw new Error(`Unsupported image${type ? ` (${type})` : ''}: use JPEG, PNG, WebP, AVIF or JPEG XL`);
  const run = await codec(`${type}-dec`);
  const image = await run(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return { image, type };
}

/** Same quality scale for every lossy format (AVIF's runs hotter, as in the app). */
export async function encode(image, format, { quality = 80, lossless = false } = {}) {
  const run = await codec(`${format}-enc`);
  let out;
  if (format === 'jpeg') out = await run(image, { quality, progressive: true, optimize_coding: true });
  else if (format === 'webp') out = await run(image, lossless ? { lossless: 1, quality: 100, exact: 1 } : { quality, method: 4 });
  else if (format === 'avif') out = await run(image, lossless ? { lossless: true } : { quality: Math.max(1, Math.round(quality * 0.68)), speed: 6 });
  else if (format === 'jxl') out = await run(image, lossless ? { lossless: true } : { quality });
  else {
    // oxipng optimises a PNG file, so the pixels go through the PNG encoder first.
    const png = await import('@jsquash/png/encode.js');
    await png.init(await wasm('@jsquash/png/codec/pkg/squoosh_png_bg.wasm'));
    out = await run(await png.default(image), { level: 2, interlace: false, optimiseAlpha: true });
  }
  return new Uint8Array(out);
}

export async function resize(image, width, height) {
  const run = await getResizer();
  return run(image, { width, height, method: 'lanczos3', fitMethod: 'stretch', premultiply: true, linearRGB: true });
}

/** Paints transparent pixels onto a colour, for formats without alpha (JPEG). */
export function flatten(image, [r, g, b] = [255, 255, 255]) {
  const d = new Uint8ClampedArray(image.data);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    if (a === 1) continue;
    d[i] = d[i] * a + r * (1 - a);
    d[i + 1] = d[i + 1] * a + g * (1 - a);
    d[i + 2] = d[i + 2] * a + b * (1 - a);
    d[i + 3] = 255;
  }
  return new globalThis.ImageData(d, image.width, image.height);
}
