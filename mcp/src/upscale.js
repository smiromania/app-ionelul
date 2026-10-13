/**
 * AI upscaling with the web app's Real-ESRGAN compact models
 * (public/models/upscale/, BSD-3-Clause) on ONNX Runtime for Node.
 *
 * onnxruntime-node (113 MB) is not a dependency of the package: the first
 * upscale installs it into the cache, so the rest of the server stays small.
 * The models (2.5 and 4.9 MB) come from app.ionelul.com (or
 * IONELUL_UPSCALE_MODELS), are checked against their sha256 and cached.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export const SCALE = 4;
export const MODELS = {
  general: { file: 'realesr-general-x4v3.onnx', sha256: 'f6fd15399101c464784f4452da3ec401b447dd12aadd21c0ed079a0d3426b23c' },
  anime: { file: 'realesr-animevideov3.onnx', sha256: '743f7afee385a9faa47b047febb53dc9305218079098b361c86c816229c22b00' },
};
const ORT_VERSION = '1.30.0';
const SOURCE = process.env.IONELUL_UPSCALE_MODELS ?? 'https://app.ionelul.com/models/upscale/';
const CACHE = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'app-ionelul-mcp');
/** Kept part of each tile and the context around it, in input pixels (as in the app). */
const CORE = 256;
const PAD = 24;

function npmInstall(prefix) {
  return new Promise((done, fail) => {
    const args = ['install', '--prefix', prefix, '--no-save', '--no-audit', '--no-fund', '--loglevel=error', `onnxruntime-node@${ORT_VERSION}`];
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { stdio: ['ignore', 'ignore', 'pipe'], shell: process.platform === 'win32' });
    let log = '';
    child.stderr.on('data', (chunk) => (log += chunk));
    child.on('error', (error) => fail(new Error(`Could not run npm to install onnxruntime-node: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`Installing onnxruntime-node failed:\n${log.trim().slice(-1000)}`))));
  });
}

let ortPromise;
/** onnxruntime-node: the package's own copy when there is one (development), else the cached install. */
function loadOrt() {
  ortPromise ??= (async () => {
    try {
      return await import('onnxruntime-node');
    } catch {
      const prefix = path.join(CACHE, `onnxruntime-node-${ORT_VERSION}`);
      const entry = path.join(prefix, 'node_modules', 'onnxruntime-node', 'package.json');
      if (!(await stat(entry).catch(() => null))) await npmInstall(prefix);
      return createRequire(entry)('onnxruntime-node');
    }
  })().catch((error) => {
    ortPromise = null;
    throw error;
  });
  return ortPromise;
}

async function model(key) {
  const { file, sha256 } = MODELS[key];
  const target = path.join(CACHE, 'upscale', `${sha256.slice(0, 16)}-${file}`);
  if (await stat(target).catch(() => null)) return target;
  let bytes;
  if (!/^https?:/.test(SOURCE)) bytes = await readFile(path.join(SOURCE, file));
  else {
    const response = await fetch(new URL(file, SOURCE));
    if (!response.ok) throw new Error(`Could not download the upscaling model (${file}: HTTP ${response.status})`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Upscaling model ${file} failed its checksum`);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(`${target}.part`, bytes);
  await rename(`${target}.part`, target);
  return target;
}

const sessions = new Map();
/** An upscaler for `key` (general or anime): `run(width, height, rgb)` resolves to RGB pixels 4x larger. */
export async function upscaler(key) {
  if (!sessions.has(key)) {
    const promise = Promise.all([loadOrt(), model(key)]).then(async ([ort, file]) => ({ ort, session: await ort.InferenceSession.create(file) }));
    promise.catch(() => sessions.delete(key));
    sessions.set(key, promise);
  }
  const { ort, session } = await sessions.get(key);
  return {
    /** `rgb` is width x height x 3 bytes; tiles keep memory small at any size. */
    async run(width, height, rgb) {
      const W = width * SCALE;
      const out = new Uint8Array(W * height * SCALE * 3);
      for (let ty = 0; ty < height; ty += CORE) {
        for (let tx = 0; tx < width; tx += CORE) {
          const coreW = Math.min(CORE, width - tx);
          const coreH = Math.min(CORE, height - ty);
          const x0 = Math.max(0, tx - PAD);
          const y0 = Math.max(0, ty - PAD);
          const tw = Math.min(width, tx + coreW + PAD) - x0;
          const th = Math.min(height, ty + coreH + PAD) - y0;
          const plane = tw * th;
          const input = new Float32Array(3 * plane);
          for (let y = 0; y < th; y++) {
            let i = ((y0 + y) * width + x0) * 3;
            for (let x = 0; x < tw; x++, i += 3) {
              const p = y * tw + x;
              input[p] = rgb[i] / 255;
              input[plane + p] = rgb[i + 1] / 255;
              input[2 * plane + p] = rgb[i + 2] / 255;
            }
          }
          const { output } = await session.run({ input: new ort.Tensor('float32', input, [1, 3, th, tw]) });
          const px = output.data;
          const ow = tw * SCALE;
          const oplane = ow * th * SCALE;
          const offX = (tx - x0) * SCALE;
          const offY = (ty - y0) * SCALE;
          for (let y = 0; y < coreH * SCALE; y++) {
            let o = ((ty * SCALE + y) * W + tx * SCALE) * 3;
            let i = (offY + y) * ow + offX;
            for (let x = 0; x < coreW * SCALE; x++, o += 3, i++) {
              out[o] = Math.min(255, Math.max(0, Math.round(px[i] * 255)));
              out[o + 1] = Math.min(255, Math.max(0, Math.round(px[oplane + i] * 255)));
              out[o + 2] = Math.min(255, Math.max(0, Math.round(px[2 * oplane + i] * 255)));
            }
          }
        }
      }
      return out;
    },
  };
}
