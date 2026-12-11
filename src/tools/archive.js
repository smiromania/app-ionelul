/**
 * ZIP and GZIP archives, shared by the File Compressor page and the MCP
 * server. GZIP goes through the platform's native Compression Streams; ZIP
 * through fflate, which deflates off the main thread.
 */
import { unzip as fflateUnzip, zip as fflateZip } from 'fflate';

/** Deflate levels offered for ZIP: 0 stores files as they are. */
export const LEVELS = { store: 0, fast: 1, normal: 6, max: 9 };

/** Already-compressed formats: deflating them again only costs time. */
const PACKED = /\.(zip|gz|tgz|bz2|xz|7z|rar|zst|jpe?g|png|gif|webp|avif|heic|jxl|mp4|m4a|mov|mkv|webm|mp3|ogg|opus|aac|flac|pdf|docx|xlsx|pptx|odt|ods|odp|epub|woff2?)$/i;

const callback = (run) => new Promise((resolve, reject) => run((error, data) => (error ? reject(error) : resolve(data))));

async function pipe(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const gzip = (bytes) => pipe(bytes, new CompressionStream('gzip'));
export const gunzip = (bytes) => pipe(bytes, new DecompressionStream('gzip'));

/** 'zip', 'gzip' or null, from the first bytes. */
export function archiveKind(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) return 'zip';
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gzip';
  return null;
}

/** `name`, or `name (2).ext`... if it is already taken. */
export function uniqueName(name, taken) {
  let out = name;
  for (let n = 2; taken.has(out); n++) out = name.replace(/(\.[^./]+)?$/, ` (${n})$1`);
  taken.add(out);
  return out;
}

/**
 * @param {{ name: string, bytes: Uint8Array }[]} files  Names may hold folders (a/b.txt).
 * @param {number} level  0 to 9.
 */
export async function createZip(files, level = LEVELS.normal) {
  const taken = new Set();
  const tree = {};
  for (const { name, bytes } of files) {
    tree[uniqueName(name, taken)] = [bytes, { level: PACKED.test(name) ? 0 : level }];
  }
  return callback((done) => fflateZip(tree, { level }, done));
}

/** Entries of a ZIP, folders left out. */
export async function readZip(bytes) {
  const entries = await callback((done) => fflateUnzip(bytes, done));
  return Object.entries(entries)
    .filter(([name]) => !name.endsWith('/'))
    .map(([name, data]) => ({ name, bytes: data }));
}

/** The original name stored in a GZIP header (FNAME), if any. */
export function gzipName(bytes) {
  if (!(bytes[3] & 0x08)) return null;
  let i = 10;
  if (bytes[3] & 0x04) i += 2 + (bytes[10] | (bytes[11] << 8));
  const end = bytes.indexOf(0, i);
  return end > i ? new TextDecoder('latin1').decode(bytes.subarray(i, end)) : null;
}

/** Every file inside a ZIP or GZIP archive. */
export async function extract(bytes, archiveName = 'archive') {
  const kind = archiveKind(bytes);
  if (kind === 'zip') return readZip(bytes);
  if (kind === 'gzip') {
    const name = gzipName(bytes) ?? (archiveName.replace(/\.t?gz$/i, (ext) => (ext.toLowerCase() === '.tgz' ? '.tar' : '')) || 'file');
    return [{ name, bytes: await gunzip(bytes) }];
  }
  throw new Error('not a ZIP or GZIP archive');
}

/**
 * A relative path that stays inside the folder it is extracted to, or null
 * for names that would escape it (../, absolute paths, drive letters).
 */
export function safeEntryPath(name) {
  const parts = name.replace(/\\/g, '/').split('/').filter((part) => part && part !== '.');
  if (/^[a-z]:/i.test(name) || name.startsWith('/') || parts.includes('..') || parts.length === 0) return null;
  return parts.join('/');
}
