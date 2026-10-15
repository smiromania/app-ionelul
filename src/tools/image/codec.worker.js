/**
 * Image codecs in a Web Worker: Squoosh's encoders compiled to WebAssembly
 * (via jSquash, Apache-2.0), so encoding never blocks the page and gives
 * smaller files than the browser's own encoders (MozJPEG, libwebp, libavif,
 * OxiPNG, libjxl). Each codec is imported only when first used. libjxl also
 * decodes JPEG XL, which only Safari reads natively.
 *
 * In:  { id, op: 'encode', image: { data, width, height }, format, options }
 *      { id, op: 'resize', image, width, height, method }
 *      { id, op: 'decode-jxl', buffer }
 * Out: { id, result } | { id, error }
 */

const loaders = {
  jpeg: () => import('@jsquash/jpeg/encode.js'),
  webp: () => import('@jsquash/webp/encode.js'),
  avif: () => import('@jsquash/avif/encode.js'),
  png: () => import('@jsquash/oxipng/optimise.js'),
  jxl: () => import('@jsquash/jxl/encode.js'),
  jxlDecode: () => import('@jsquash/jxl/decode.js'),
  resize: () => import('@jsquash/resize/index.js'),
};
const modules = {};
const load = (name) => (modules[name] ??= loaders[name]().then((module) => module.default));

const toImageData = ({ data, width, height }) => new ImageData(new Uint8ClampedArray(data.buffer ?? data), width, height);

async function encode(image, format, options) {
  const imageData = toImageData(image);
  const run = await load(format);
  switch (format) {
    case 'jpeg':
      return run(imageData, { quality: options.quality, progressive: true, optimize_coding: true });
    case 'webp':
      return run(imageData, options.lossless ? { lossless: 1, quality: 100, exact: 1 } : { quality: options.quality, method: 4 });
    case 'avif':
      // libavif's quality scale runs "hotter" than JPEG's: its default of 50
      // looks like JPEG at ~80. Map so the same slider value means a similar
      // visual quality in every format.
      return run(
        imageData,
        options.lossless ? { lossless: true } : { quality: Math.max(1, Math.round(options.quality * 0.68)), speed: options.speed ?? 6 },
      );
    case 'jxl':
      return run(imageData, options.lossless ? { lossless: true } : { quality: options.quality });
    case 'png':
      return run(imageData, { level: options.level ?? 2, interlace: false, optimiseAlpha: true });
    default:
      throw new Error(`Unknown format ${format}`);
  }
}

self.addEventListener('message', async ({ data }) => {
  const { id, op } = data;
  try {
    if (op === 'encode') {
      const buffer = await encode(data.image, data.format, data.options ?? {});
      self.postMessage({ id, result: buffer }, [buffer]);
    } else if (op === 'decode-jxl') {
      const decode = await load('jxlDecode');
      const out = await decode(data.buffer);
      self.postMessage({ id, result: { data: out.data, width: out.width, height: out.height } }, [out.data.buffer]);
    } else if (op === 'resize') {
      const resize = await load('resize');
      const out = await resize(toImageData(data.image), {
        width: data.width,
        height: data.height,
        method: data.method ?? 'lanczos3',
        fitMethod: 'stretch',
        premultiply: true,
        linearRGB: true,
      });
      self.postMessage({ id, result: { data: out.data, width: out.width, height: out.height } }, [out.data.buffer]);
    }
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
});
