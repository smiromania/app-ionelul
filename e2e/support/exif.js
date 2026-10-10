const ASCII = 2;
const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const SIZES = { [ASCII]: 1, [SHORT]: 2, [LONG]: 4, [RATIONAL]: 8 };

const ascii = (tag, text) => ({ tag, type: ASCII, count: text.length + 1, bytes: Buffer.from(`${text}\0`, 'latin1') });
const rationals = (tag, values) => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach(([n, d], i) => {
    bytes.writeUInt32LE(n, i * 8);
    bytes.writeUInt32LE(d, i * 8 + 4);
  });
  return { tag, type: RATIONAL, count: values.length, bytes };
};
const pointer = (tag) => ({ tag, type: LONG, count: 1, pointer: true });

/** Writes one IFD at `offset` (from the TIFF start); pointer entries get `targets[tag]`. */
function ifd(entries, offset, targets = {}) {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  const head = Buffer.alloc(2 + sorted.length * 12 + 4);
  head.writeUInt16LE(sorted.length, 0);
  const data = [];
  let dataOffset = offset + head.length;
  sorted.forEach((entry, i) => {
    const at = 2 + i * 12;
    head.writeUInt16LE(entry.tag, at);
    head.writeUInt16LE(entry.type, at + 2);
    head.writeUInt32LE(entry.count, at + 4);
    if (entry.pointer) return head.writeUInt32LE(targets[entry.tag], at + 8);
    if (entry.count * SIZES[entry.type] <= 4) return entry.bytes.copy(head, at + 8);
    head.writeUInt32LE(dataOffset, at + 8);
    data.push(entry.bytes);
    dataOffset += entry.bytes.length + (entry.bytes.length % 2);
    if (entry.bytes.length % 2) data.push(Buffer.alloc(1));
  });
  return Buffer.concat([head, ...data]);
}

const dms = (value) => {
  const deg = Math.floor(value);
  const min = Math.floor((value - deg) * 60);
  const sec = Math.round(((value - deg) * 60 - min) * 60 * 100);
  return [[deg, 1], [min, 1], [sec, 100]];
};

/** An APP1 Exif segment with camera, author, date and GPS tags. */
export function exifSegment({ make, model, artist, taken, lat, lon }) {
  const gpsEntries = [ascii(0x0001, 'N'), rationals(0x0002, dms(lat)), ascii(0x0003, 'E'), rationals(0x0004, dms(lon))];
  const exifEntries = [ascii(0x9003, taken)];
  const ifd0Entries = [ascii(0x010f, make), ascii(0x0110, model), ascii(0x013b, artist), pointer(0x8769), pointer(0x8825)];
  const header = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
  // Sizes first, so the pointers can be filled in.
  const ifd0Size = ifd(ifd0Entries, 8, { 0x8769: 0, 0x8825: 0 }).length;
  const exifAt = 8 + ifd0Size;
  const exif = ifd(exifEntries, exifAt);
  const gpsAt = exifAt + exif.length;
  const tiff = Buffer.concat([header, ifd(ifd0Entries, 8, { 0x8769: exifAt, 0x8825: gpsAt }), exif, ifd(gpsEntries, gpsAt)]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xe1]), length, body]);
}

/** Puts an Exif segment right after a JPEG's SOI marker. */
export const withExif = (jpeg, tags) => Buffer.concat([jpeg.subarray(0, 2), exifSegment(tags), jpeg.subarray(2)]);
