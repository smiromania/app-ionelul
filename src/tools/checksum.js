/**
 * File hashing with hash-wasm (WebAssembly). Files are read in chunks, so
 * multi-gigabyte files hash without loading them into memory.
 */

export const ALGORITHMS = {
  md5: { label: 'MD5', create: (h) => h.createMD5() },
  sha1: { label: 'SHA-1', create: (h) => h.createSHA1() },
  sha256: { label: 'SHA-256', create: (h) => h.createSHA256() },
  sha384: { label: 'SHA-384', create: (h) => h.createSHA384() },
  sha512: { label: 'SHA-512', create: (h) => h.createSHA512() },
  sha3: { label: 'SHA3-256', create: (h) => h.createSHA3(256) },
  blake3: { label: 'BLAKE3', create: (h) => h.createBLAKE3() },
  crc32: { label: 'CRC32', create: (h) => h.createCRC32() },
  xxh64: { label: 'xxHash64', create: (h) => h.createXXHash64() },
};

/** Which algorithm a pasted hash most likely is, by length (hex digits). */
export const LENGTH_HINT = { 8: ['crc32'], 16: ['xxh64'], 32: ['md5'], 40: ['sha1'], 64: ['sha256', 'sha3', 'blake3'], 96: ['sha384'], 128: ['sha512'] };

const CHUNK = 8 * 1024 * 1024;

/**
 * @param {Blob} blob
 * @param {string[]} algorithms  Keys of ALGORITHMS.
 * @param {(done: number) => void} onProgress  Bytes hashed so far.
 * @param {{ cancelled: boolean }} [signal]
 * @returns {Promise<Record<string, string>>}  Lowercase hex digests.
 */
export async function hashBlob(blob, algorithms, onProgress, signal) {
  const lib = await import('hash-wasm');
  const hashers = await Promise.all(algorithms.map((id) => ALGORITHMS[id].create(lib)));
  hashers.forEach((h) => h.init());
  for (let offset = 0; offset < blob.size; offset += CHUNK) {
    if (signal?.cancelled) throw new Error('cancelled');
    const chunk = new Uint8Array(await blob.slice(offset, offset + CHUNK).arrayBuffer());
    hashers.forEach((h) => h.update(chunk));
    onProgress?.(Math.min(blob.size, offset + CHUNK));
  }
  return Object.fromEntries(algorithms.map((id, i) => [id, hashers[i].digest('hex')]));
}

/**
 * Parses checksum files: "hash  name" / "hash *name" (sha256sum, md5sum) and
 * BSD style "SHA256 (name) = hash", and SFV "name CRC32" when `sfv` is set.
 * @returns {Map<string, string>}  file name -> lowercase hash
 */
export function parseChecksumFile(text, { sfv = false } = {}) {
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (sfv) {
      const entry = /^(?!;)(.+?)\s+([a-f\d]{8})\s*$/i.exec(line);
      if (entry) map.set(entry[1].split(/[\\/]/).pop(), entry[2].toLowerCase());
      continue;
    }
    const gnu = /^\\?([a-f\d]{8,128})\s+\*?(.+?)\s*$/i.exec(line);
    const bsd = /^[\w-]+\s*\((.+)\)\s*=\s*([a-f\d]{8,128})\s*$/i.exec(line);
    if (gnu) map.set(gnu[2].split(/[\\/]/).pop(), gnu[1].toLowerCase());
    else if (bsd) map.set(bsd[1].split(/[\\/]/).pop(), bsd[2].toLowerCase());
  }
  return map;
}

export const isChecksumFile = (file) =>
  /\.(md5|sha1|sha256|sha384|sha512|sha3|b3|blake3|sfv|sum)$|^(SHA\d*|MD5|B3)SUMS?(\.txt)?$/i.test(file.name) && file.size < 1024 * 1024;
