/** Plain ONNX models: downloaded once into the cache, checked, and run on ONNX Runtime for Node. */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CACHE, installed } from './install.js';

/* global __ORT_NODE_VERSION__ -- set by build.mjs */
export const loadOrt = () => installed('onnxruntime-node', __ORT_NODE_VERSION__, () => import('onnxruntime-node'));

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url}: HTTP ${response.status}`);
  return response;
}

/** The path of a model file ({ url, sha256 }) in the cache folder `dir`. */
export async function cachedModel({ url, sha256 }, dir) {
  const target = path.join(CACHE, dir, `${sha256.slice(0, 16)}-${path.basename(url)}`);
  if (await stat(target).catch(() => null)) return target;
  await mkdir(path.dirname(target), { recursive: true });
  const part = `${target}.${process.pid}.part`;
  try {
    const hash = createHash('sha256');
    const body = Readable.fromWeb((await get(url)).body);
    body.on('data', (chunk) => hash.update(chunk));
    await pipeline(body, createWriteStream(part));
    if (hash.digest('hex') !== sha256) throw new Error(`${path.basename(url)} failed its checksum`);
    await rename(part, target);
  } finally {
    await rm(part, { force: true });
  }
  return target;
}

/** A small JSON file next to the models; `url` names a fixed revision. */
export async function cachedJson(url, dir) {
  const target = path.join(CACHE, dir, path.basename(url));
  const saved = await readFile(target, 'utf8').catch(() => null);
  if (saved) return JSON.parse(saved);
  const text = await (await get(url)).text();
  const value = JSON.parse(text);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(`${target}.${process.pid}.part`, text);
  await rename(`${target}.${process.pid}.part`, target);
  return value;
}

/** Tells the client how far a long call is, when it asked to know. */
export function progress({ _meta, sendNotification }) {
  const progressToken = _meta?.progressToken;
  if (progressToken === undefined) return () => {};
  return (done, total, message) => sendNotification({ method: 'notifications/progress', params: { progressToken, progress: done, total, message } }).catch(() => {});
}
