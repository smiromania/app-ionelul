/**
 * HEIC/HEIF (iPhone photos) support for every tool's file input.
 *
 * Safari decodes HEIC natively, so the file passes through untouched. Other
 * browsers can't, so it's converted to PNG with heic-to (libheif compiled to
 * WebAssembly, LGPL-3.0). That ~3 MB chunk is only downloaded the first time
 * someone opens a HEIC file. The `csp` build avoids `new Function`, which the
 * site's Content-Security-Policy blocks.
 */

const HEIC_TYPES = ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'];
export const HEIC_ACCEPT = [...HEIC_TYPES, '.heic', '.heif'];

/** Windows and some Android browsers report HEIC files with an empty type. */
export function isHeicFile(file) {
  return HEIC_TYPES.includes(file.type) || /\.(heic|heif)$/i.test(file.name);
}

async function decodesNatively(file) {
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    return true;
  } catch {
    return false;
  }
}

/** Returns a file every browser API in the tools can read. */
export async function toBrowserImage(file) {
  if (!isHeicFile(file) || (await decodesNatively(file))) return file;
  const { heicTo } = await import('heic-to/csp');
  const png = await heicTo({ blob: file, type: 'image/png' });
  return new File([png], file.name.replace(/\.(heic|heif)$/i, '.png'), { type: 'image/png' });
}
