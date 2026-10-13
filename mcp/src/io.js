/** Reading inputs and writing outputs on the user's disk. */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const resolve = (file) => path.resolve(file.replace(/^~(?=$|\/)/, process.env.HOME ?? '~'));

export async function read(file) {
  return new Uint8Array(await readFile(resolve(file)));
}

export const exists = (file) => access(file).then(() => true, () => false);

/** `input` with a suffix and/or new extension, next to it. */
export function besides(input, suffix, ext) {
  const parsed = path.parse(resolve(input));
  return path.join(parsed.dir, `${parsed.name}${suffix}${ext ?? parsed.ext}`);
}

/** Writes `bytes`; existing files are kept unless `overwrite`. Returns the absolute path. */
export async function write(file, bytes, { overwrite = false } = {}) {
  const target = resolve(file);
  if (!overwrite && (await exists(target))) throw new Error(`${target} already exists (pass overwrite: true to replace it)`);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  return target;
}

export const kb = (bytes) => `${Math.max(1, Math.round(bytes.length / 1024))} kB`;
