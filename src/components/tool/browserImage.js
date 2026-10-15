/**
 * HEIC/HEIF (iPhone photos) and JPEG XL support for every tool's file input.
 *
 * Safari decodes both natively, so the file passes through untouched. Other
 * browsers can't, so it's converted to PNG: HEIC with heic-to (libheif
 * compiled to WebAssembly, LGPL-3.0), JPEG XL with libjxl in the codec worker
 * (via jSquash, BSD-3-Clause). Each decoder is only downloaded the first time
 * someone opens such a file. heic-to's `csp` build avoids `new Function`,
 * which the site's Content-Security-Policy blocks.
 */

const HEIC_TYPES = ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'];
const JXL_TYPES = ['image/jxl'];
export const HEIC_ACCEPT = [...HEIC_TYPES, '.heic', '.heif'];
export const JXL_ACCEPT = [...JXL_TYPES, '.jxl'];
/** Every format toBrowserImage converts, for an <input type="file" accept>. */
export const CONVERTED_ACCEPT = [...HEIC_ACCEPT, ...JXL_ACCEPT];

/** Windows and some Android browsers report HEIC files with an empty type. */
export function isHeicFile(file) {
  return HEIC_TYPES.includes(file.type) || /\.(heic|heif)$/i.test(file.name ?? '');
}

/** No browser but Safari knows the JPEG XL type, so most report it empty. */
export function isJxlFile(file) {
  return JXL_TYPES.includes(file.type) || /\.jxl$/i.test(file.name ?? '');
}

/** Whether toBrowserImage may need to convert this file. */
export const needsConversion = (file) => isHeicFile(file) || isJxlFile(file);

async function decodesNatively(file) {
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    return true;
  } catch {
    return false;
  }
}

async function jxlToPng(file) {
  const { decodeJxl } = await import('../../tools/image/codecs');
  const imageData = await decodeJxl(await file.arrayBuffer());
  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext('2d').putImageData(imageData, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** Returns a file every browser API in the tools can read. */
export async function toBrowserImage(file) {
  if (!needsConversion(file) || (await decodesNatively(file))) return file;
  let png;
  if (isJxlFile(file)) {
    png = await jxlToPng(file);
  } else {
    const { heicTo } = await import('heic-to/csp');
    png = await heicTo({ blob: file, type: 'image/png' });
  }
  return new File([png], (file.name ?? 'image').replace(/\.(heic|heif|jxl)$/i, '.png'), { type: 'image/png' });
}
