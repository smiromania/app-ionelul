/** UUID v4 / v7 generation and inspection, using the browser's crypto random numbers. */

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const dashed = (h) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

export function uuidV4() {
  return crypto.randomUUID();
}

/** UUID v7: 48-bit Unix millisecond timestamp, then random bits. Sorts by creation time. */
export function uuidV7(now = Date.now()) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(now / 2 ** (8 * (5 - i))) & 0xff;
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return dashed(hex(bytes));
}

export const NIL = '00000000-0000-0000-0000-000000000000';

export function formatUuid(uuid, { upper, hyphens, braces }) {
  let out = hyphens ? uuid : uuid.replace(/-/g, '');
  if (upper) out = out.toUpperCase();
  return braces ? `{${out}}` : out;
}

/** Reads a pasted UUID in any common spelling; null when it is not one. */
export function inspectUuid(text) {
  const clean = text.trim().replace(/^urn:uuid:/i, '').replace(/^\{|\}$/g, '').replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(clean)) return null;
  const version = parseInt(clean[12], 16);
  const variantNibble = parseInt(clean[16], 16);
  const variant = variantNibble >> 2 === 2 ? 'rfc' : variantNibble >> 3 === 0 ? 'ncs' : variantNibble >> 1 === 6 ? 'microsoft' : 'future';
  const isNil = /^0+$/.test(clean);
  const time = version === 7 ? new Date(parseInt(clean.slice(0, 12), 16)) : null;
  return { canonical: dashed(clean), version, variant, isNil, time };
}
