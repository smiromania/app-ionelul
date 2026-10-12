/**
 * Barcode rendering with bwip-js (Barcode Writer in Pure PostScript).
 *
 * Sizes are physical: the module (narrowest bar) width and the bar height in
 * mm. bwip-js draws one module per unit at scale 1, at 72 units per inch, so
 * heights given to it are scaled to match.
 */

/** bwip-js is ~2 MB, so it's loaded on demand; `loadBwip()` must resolve before rendering. */
let bwip = null;
export async function loadBwip() {
  bwip ??= await import('bwip-js/browser');
  return bwip;
}

/** Types offered, in menu order. `sample` fills the field on first switch. */
export const TYPES = {
  ean13: { bcid: 'ean13', sample: '590123412345', group: 'retail', moduleMM: 0.33, heightMM: 22.85 },
  ean8: { bcid: 'ean8', sample: '9638507', group: 'retail', moduleMM: 0.33, heightMM: 18.23 },
  upca: { bcid: 'upca', sample: '03600029145', group: 'retail', moduleMM: 0.33, heightMM: 22.85 },
  upce: { bcid: 'upce', sample: '0123456', group: 'retail', moduleMM: 0.33, heightMM: 22.85 },
  isbn: { bcid: 'isbn', sample: '978-3-16-148410', group: 'retail', moduleMM: 0.33, heightMM: 22.85 },
  code128: { bcid: 'code128', sample: 'ABC-12345', group: 'general', moduleMM: 0.25, heightMM: 15 },
  code39: { bcid: 'code39', sample: 'ABC-123', group: 'general', moduleMM: 0.25, heightMM: 15 },
  code93: { bcid: 'code93', sample: 'ABC-123', group: 'general', moduleMM: 0.25, heightMM: 15 },
  itf14: { bcid: 'itf14', sample: '1540014128876', group: 'logistics', moduleMM: 0.5, heightMM: 32 },
  interleaved2of5: { bcid: 'interleaved2of5', sample: '12345678', group: 'logistics', moduleMM: 0.33, heightMM: 15 },
  'gs1-128': { bcid: 'gs1-128', sample: '(01)09501101530003(17)271231(10)AB12', group: 'logistics', moduleMM: 0.33, heightMM: 15 },
  codabar: { bcid: 'rationalizedCodabar', sample: 'A123456B', group: 'general', moduleMM: 0.33, heightMM: 15 },
  datamatrix: { bcid: 'datamatrix', sample: 'https://app.ionelul.com', group: 'matrix', moduleMM: 0.5, matrix: true },
  gs1datamatrix: { bcid: 'gs1datamatrix', sample: '(01)09501101530003(17)271231(10)AB12', group: 'matrix', moduleMM: 0.5, matrix: true },
  pdf417: { bcid: 'pdf417', sample: 'app.ionelul.com', group: 'matrix', moduleMM: 0.33, matrix: true },
  azteccode: { bcid: 'azteccode', sample: 'https://app.ionelul.com', group: 'matrix', moduleMM: 0.5, matrix: true },
};

/** Types whose text line can be switched off. */
export const hasText = (type) => !TYPES[type].matrix;
/** Retail types get the < > quiet-zone markers option. */
export const hasGuards = (type) => ['ean13', 'ean8', 'isbn'].includes(type);

/** Units per mm at bwip-js scale 1 (it works at 72 dpi). */
const UNITS_PER_MM = 72 / 25.4;

export function bwipOptions(type, text, o, scale, moduleMM) {
  const spec = TYPES[type];
  let bcid = spec.bcid;
  let value = text.trim();
  // bwip-js wants an ISBN with dashes; plain digits are the same EAN-13.
  if (type === 'isbn' && /^\d{12,13}$/.test(value)) bcid = 'ean13';
  if (type === 'codabar' && /^\d+$/.test(value)) value = `A${value}A`;
  const opts = {
    bcid,
    text: value,
    scale,
    includetext: hasText(type) && o.showText,
    textxalign: 'center',
    barcolor: o.barColor.replace('#', ''),
    textcolor: o.barColor.replace('#', ''),
    paddingwidth: o.quietZone,
    paddingheight: spec.matrix ? o.quietZone : Math.min(2, o.quietZone),
    rotate: o.rotate,
  };
  if (!o.transparent) opts.backgroundcolor = o.background.replace('#', '');
  if (!spec.matrix) {
    // Bar height in bwip "mm" (72 dpi) so it comes out at heightMM at this module size.
    opts.height = o.heightMM / moduleMM / UNITS_PER_MM;
  }
  if (hasGuards(type) && o.guards) opts.guardwhitespace = true;
  if (type === 'itf14' && !o.bearer) opts.showborder = false;
  if (type === 'pdf417') opts.rowmult = 3;
  // Code 93's two check characters are mandatory; scanners reject codes without them.
  if (type === 'code93') opts.includecheck = true;
  return opts;
}

/**
 * SVG markup sized in mm, so it prints at the exact size.
 * @param {object} o  { moduleMM, heightMM, showText, barColor, background,
 *                      transparent, quietZone, rotate, guards, bearer }
 */
export function renderSvg(type, text, o) {
  const svg = bwip.toSVG(bwipOptions(type, text, o, 1, o.moduleMM));
  const [, , w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  return {
    svg: svg.replace('<svg ', `<svg width="${(w * o.moduleMM).toFixed(3)}mm" height="${(h * o.moduleMM).toFixed(3)}mm" `),
    widthMM: w * o.moduleMM,
    heightMM: h * o.moduleMM,
  };
}

/**
 * Raster at `dpi`. The module is a whole number of pixels so bars stay
 * sharp; the actual module width is returned.
 */
export function renderCanvas(type, text, o, dpi) {
  const scale = Math.max(1, Math.round((o.moduleMM * dpi) / 25.4));
  const moduleMM = (scale * 25.4) / dpi;
  const canvas = document.createElement('canvas');
  bwip.toCanvas(canvas, bwipOptions(type, text, o, scale, moduleMM));
  return { canvas, moduleMM };
}

/** Maps a bwip-js error to a message key (badCheckDigit, badLength, badCharacter) or null. */
export function errorKey(error) {
  const code = /^bwipp\.(\w+?)#/.exec(error?.message ?? '')?.[1] ?? '';
  if (/CheckDigit/i.test(code)) return 'badCheckDigit';
  if (/Length|NumDashes|DashesDigits/i.test(code)) return 'badLength';
  if (/Character|StartStop/i.test(code)) return 'badCharacter';
  if (/^GS1/i.test(code)) return 'badGs1';
  return null;
}

/** The bwip-js message without its code prefix. */
export const errorText = (error) => (error?.message ?? '').replace(/^bwipp\.\w+#\d+:\s*/, '');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Writes the resolution into a PNG (pHYs) or JPEG (JFIF density) so it
 * prints at the right physical size.
 */
export async function withDpi(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === 'image/jpeg' && bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a) {
    bytes[13] = 1;
    bytes[14] = dpi >> 8;
    bytes[15] = dpi & 0xff;
    bytes[16] = dpi >> 8;
    bytes[17] = dpi & 0xff;
    return new Blob([bytes], { type: blob.type });
  }
  if (blob.type === 'image/png') {
    const ppm = Math.round(dpi / 0.0254);
    const chunk = new Uint8Array(21);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
    view.setUint32(8, ppm);
    view.setUint32(12, ppm);
    chunk[16] = 1;
    view.setUint32(17, crc32(chunk.subarray(4, 17)));
    const ihdrEnd = 8 + 8 + 13 + 4;
    const out = new Uint8Array(bytes.length + chunk.length);
    out.set(bytes.subarray(0, ihdrEnd));
    out.set(chunk, ihdrEnd);
    out.set(bytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
    return new Blob([out], { type: blob.type });
  }
  return blob;
}

/**
 * First column of a CSV / TSV / text file, one value per line. Quoted cells
 * (with "" escapes) are unwrapped; `skipHeader` drops the first row.
 */
export function firstColumn(text, skipHeader) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let cell;
    if (line.startsWith('"')) {
      const match = line.match(/^"((?:[^"]|"")*)"/);
      cell = match ? match[1].replace(/""/g, '"') : line;
    } else {
      cell = line.split(/[,;\t]/)[0];
    }
    rows.push(cell.trim());
  }
  return (skipHeader ? rows.slice(1) : rows).filter(Boolean);
}
