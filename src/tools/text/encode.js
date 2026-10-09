/** Base64 and URL encoding for the encoder tool. Every function throws on invalid input. */

const CHUNK = 0x8000;

export function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

export function base64ToBytes(text) {
  // Accepts the URL-safe alphabet and missing padding too.
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (/[^A-Za-z0-9+/]/.test(clean) || clean.length % 4 === 1) throw new Error('base64');
  const binary = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function formatBase64(base64, { urlSafe, wrap }) {
  let out = base64;
  if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return wrap ? (out.match(/.{1,76}/g) ?? []).join('\n') : out;
}

export const encodeBase64Text = (text, options) => formatBase64(bytesToBase64(new TextEncoder().encode(text)), options);

/** Decodes to text, or throws 'binary' when the bytes are not valid UTF-8 (the caller offers a file download). */
export function decodeBase64Text(text) {
  const bytes = base64ToBytes(text);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('binary');
  }
}

export const encodeUrl = (text, full) => (full ? encodeURI(text) : encodeURIComponent(text));
export const decodeUrl = (text, full) => (full ? decodeURI(text) : decodeURIComponent(text.replace(/\+/g, ' ')));
