/**
 * Barcode reading with zxing-cpp (zxing-wasm): QR, Micro QR, Data Matrix,
 * Aztec, PDF417 and every common 1D format. The WebAssembly file is bundled
 * and served from this site instead of the library's default CDN.
 */
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

prepareZXingModule({
  overrides: {
    locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
  },
});

const FAST = { tryHarder: false, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 4 };
const THOROUGH = { tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, tryDenoise: true, maxNumberOfSymbols: 64 };

function normalize(result) {
  const p = result.position;
  return {
    format: result.format,
    text: result.text,
    bytes: result.bytes,
    ecLevel: result.ecLevel || null,
    points: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft].map(({ x, y }) => ({ x, y })),
  };
}

/** Reads a camera frame: quick settings, a few codes at most. */
export async function readFrame(imageData) {
  const results = await readBarcodes(imageData, FAST);
  return results.filter((r) => r.isValid).map(normalize);
}

/** Reads a still image as thoroughly as possible, every code in it. */
export async function readImage(imageData) {
  const results = await readBarcodes(imageData, THOROUGH);
  return results.filter((r) => r.isValid).map(normalize);
}
