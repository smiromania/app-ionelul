/**
 * Lossless metadata removal: only metadata blocks are cut out of the file,
 * the compressed image data is copied byte for byte.
 *
 *  - JPEG: drops APP1 (EXIF/XMP), APP12-13 (IPTC/Photoshop), APP2 except the
 *    ICC colour profile, and COM comments. If the photo relied on EXIF
 *    orientation, a minimal EXIF block with only Orientation is written back.
 *  - PNG: drops tEXt, zTXt, iTXt, eXIf and tIME chunks.
 *  - WebP: drops the EXIF and XMP chunks and clears their VP8X flags.
 */

const ascii = (bytes, offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length));

/** APP1 segment holding only an EXIF Orientation tag. */
function orientationSegment(orientation) {
  const tiff = [
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // little-endian TIFF, IFD at 8
    0x01, 0x00, // one entry
    0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation, 0x00, 0x00, 0x00, // Orientation SHORT x1
    0x00, 0x00, 0x00, 0x00, // no next IFD
  ];
  const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff]; // "Exif\0\0"
  const length = payload.length + 2;
  return new Uint8Array([0xff, 0xe1, length >> 8, length & 0xff, ...payload]);
}

function stripJpeg(bytes, orientation) {
  const kept = []; // header segments we keep, in order
  let i = 2;
  let rest = null; // from the start of scan to the end: image data
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error('Unexpected JPEG structure');
    const marker = bytes[i + 1];
    if (marker === 0xda) {
      rest = bytes.subarray(i);
      break;
    }
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    const isIcc = marker === 0xe2 && ascii(bytes, i + 4, 11) === 'ICC_PROFILE';
    const drop = marker === 0xe1 || marker === 0xec || marker === 0xed || marker === 0xfe || (marker === 0xe2 && !isIcc);
    if (!drop) kept.push({ marker, bytes: bytes.subarray(i, i + 2 + length) });
    i += 2 + length;
  }
  if (!rest) throw new Error('No image data in JPEG');
  // A rotated photo keeps a minimal EXIF block with just its orientation,
  // placed after JFIF (APP0) as the JPEG/EXIF specs expect.
  if (orientation > 1) {
    const at = kept[0]?.marker === 0xe0 ? 1 : 0;
    kept.splice(at, 0, { marker: 0xe1, bytes: orientationSegment(orientation) });
  }
  return concat([bytes.subarray(0, 2), ...kept.map((segment) => segment.bytes), rest]);
}

const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

function stripPng(bytes) {
  const parts = [bytes.subarray(0, 8)];
  let i = 8;
  while (i < bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + i).getUint32(0);
    const type = ascii(bytes, i + 4, 4);
    const chunk = bytes.subarray(i, i + 12 + length);
    if (!PNG_DROP.has(type)) parts.push(chunk);
    i += 12 + length;
    if (type === 'IEND') break;
  }
  return concat(parts);
}

function stripWebp(bytes) {
  const parts = [];
  let i = 12;
  while (i < bytes.length) {
    const type = ascii(bytes, i, 4);
    const size = new DataView(bytes.buffer, bytes.byteOffset + i + 4).getUint32(0, true);
    const total = 8 + size + (size % 2);
    let chunk = bytes.subarray(i, i + total);
    if (type === 'VP8X') {
      chunk = chunk.slice();
      chunk[8] &= ~(0x08 | 0x04); // EXIF and XMP flags
    }
    if (type !== 'EXIF' && type !== 'XMP ') parts.push(chunk);
    i += total;
  }
  const body = concat(parts);
  const out = new Uint8Array(12 + body.length);
  out.set(bytes.subarray(0, 12));
  new DataView(out.buffer).setUint32(4, 4 + body.length, true);
  out.set(body, 12);
  return out;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Which formats can be cleaned without re-encoding. */
export function losslessFormat(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (ascii(bytes, 1, 3) === 'PNG') return 'png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  return null;
}

/**
 * @param {Uint8Array} bytes
 * @param {{ orientation?: number }} [options]  EXIF orientation to preserve (JPEG).
 * @returns {Uint8Array|null} cleaned bytes, or null if the format needs re-encoding.
 */
export function stripMetadata(bytes, { orientation = 1 } = {}) {
  switch (losslessFormat(bytes)) {
    case 'jpeg':
      return stripJpeg(bytes, orientation);
    case 'png':
      return stripPng(bytes);
    case 'webp':
      return stripWebp(bytes);
    default:
      return null;
  }
}
