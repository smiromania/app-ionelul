/**
 * Copies runtime files that libraries fetch on demand into public/, so they
 * are served from this origin (the CSP only allows 'self' for most of them)
 * and documents never depend on a third-party CDN:
 *
 * public/pdfjs/      PDF.js
 *   cmaps/           character maps for CJK and other non-embedded fonts
 *   standard_fonts/  the 14 standard PDF fonts, for files that don't embed them
 *   wasm/            JPEG 2000 / JBIG2 decoders and colour management
 *   iccs/            colour profiles
 *   (quickjs, the scripting engine, is skipped: PDF JavaScript never runs)
 *
 * public/tesseract/  Tesseract.js OCR
 *   worker.min.js    the OCR worker
 *   core/            LSTM engine builds (relaxed SIMD, SIMD, plain; the worker picks one)
 *   lang/            "best_int" models for the OCR languages offered (~2-4 MB each,
 *                    fetched only when that language is picked)
 *
 * public/mediapipe/  MediaPipe Tasks Vision (face detection and landmarks)
 *   wasm/            SIMD and non-SIMD builds; the models live in public/models/
 *
 * public/onnxruntime/  ONNX Runtime Web's WASM-only build (~14 MB), for the
 *                    watermark remover's inpainting model (the other AI tools
 *                    run through Transformers.js, whose build is too big to host)
 *
 * public/onnxruntime-webgpu/  ONNX Runtime Web's WebGPU build, for the video upscaler.
 *                    Its WASM (~27 MB) is gzipped to fit
 *                    Cloudflare's 25 MiB per-file limit; skipped when it already
 *                    matches the installed version.
 *
 * public/pyodide/    Pyodide, the Python runtime of the online IDE (packages
 *                    such as numpy come from jsDelivr, only when imported)
 *
 * public/ffmpeg/     ffmpeg.wasm's core, for videos the browser itself can't decode
 *                    (the ADHD demo converts them first). The WASM is gzipped
 *                    to fit Cloudflare's 25 MiB per-file limit; skipped when it
 *                    already matches the installed version.
 *
 * public/clang/      YoWASP Clang/LLD, the C and C++ compiler of the online IDE.
 *                    The compiler and its sysroot are gzipped (*.gz) to fit
 *                    Cloudflare's 25 MiB per-file limit; src/tools/ide/worker.js
 *                    unpacks them. Gzipping takes a while, so it is skipped
 *                    when public/clang/ already matches the installed version.
 *
 * Runs before `dev` and `build` (see package.json). These folders are
 * gitignored, so they always match the installed package versions.
 */
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = join(ROOT, 'node_modules');
const PUBLIC = join(ROOT, 'public');

/** Keep in step with src/tools/pdf/ocr.js (OCR_LANGUAGES). */
const OCR_LANGUAGES = ['eng', 'ron', 'deu', 'fra', 'spa', 'ita', 'hun', 'por', 'nld', 'pol', 'ces', 'bul', 'ukr', 'tur'];

async function copyPdfjs() {
  const src = join(MODULES, 'pdfjs-dist');
  const dest = join(PUBLIC, 'pdfjs');
  await rm(dest, { recursive: true, force: true });
  for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    await cp(join(src, dir), join(dest, dir), { recursive: true, filter: (path) => !/quickjs/i.test(path) });
  }
  await cp(join(src, 'LICENSE'), join(dest, 'LICENSE'));
}

async function copyTesseract() {
  const dest = join(PUBLIC, 'tesseract');
  await rm(dest, { recursive: true, force: true });
  await mkdir(join(dest, 'core'), { recursive: true });
  await mkdir(join(dest, 'lang'), { recursive: true });

  await cp(join(MODULES, 'tesseract.js', 'dist', 'worker.min.js'), join(dest, 'worker.min.js'));
  await cp(join(MODULES, 'tesseract.js', 'LICENSE.md'), join(dest, 'LICENSE.md'));

  const core = join(MODULES, 'tesseract.js-core');
  for (const file of await readdir(core)) {
    if (/^tesseract-core(-simd|-relaxedsimd)?-lstm\.(js|wasm|wasm\.js)$/.test(file)) await cp(join(core, file), join(dest, 'core', file));
  }

  for (const lang of OCR_LANGUAGES) {
    const file = `${lang}.traineddata.gz`;
    await cp(join(MODULES, '@tesseract.js-data', lang, '4.0.0_best_int', file), join(dest, 'lang', file));
  }
}

async function copyMediapipe() {
  const dest = join(PUBLIC, 'mediapipe', 'wasm');
  await rm(join(PUBLIC, 'mediapipe'), { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  const src = join(MODULES, '@mediapipe', 'tasks-vision', 'wasm');
  for (const file of await readdir(src)) {
    // The "module" variants are for ES-module workers, which we don't use.
    if (/^vision_wasm(_nosimd)?_internal\.(js|wasm)$/.test(file)) await cp(join(src, file), join(dest, file));
  }
}

async function copyOnnxruntime() {
  const src = join(MODULES, 'onnxruntime-web', 'dist');
  const dest = join(PUBLIC, 'onnxruntime');
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  await cp(join(src, 'ort-wasm-simd-threaded.wasm'), join(dest, 'ort-wasm-simd-threaded.wasm'));
}

async function copyOnnxruntimeWebgpu() {
  const src = join(MODULES, 'onnxruntime-web');
  const dest = join(PUBLIC, 'onnxruntime-webgpu');
  const { version: installed } = JSON.parse(await readFile(join(src, 'package.json'), 'utf8'));
  // The WebGPU bundle loads the asyncify build, not the JSEP one.
  const version = `${installed} asyncify`;
  const stamp = join(dest, 'VERSION');
  if ((await readFile(stamp, 'utf8').catch(() => '')) === version) return;
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  await pipeline(createReadStream(join(src, 'dist', 'ort-wasm-simd-threaded.asyncify.wasm')), createGzip({ level: 9 }), createWriteStream(join(dest, 'ort-wasm-simd-threaded.asyncify.wasm.gz')));
  await writeFile(stamp, version);
}

async function copyPyodide() {
  const src = join(MODULES, 'pyodide');
  const dest = join(PUBLIC, 'pyodide');
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  for (const file of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) await cp(join(src, file), join(dest, file));
}

async function copyFfmpeg() {
  const src = join(MODULES, '@ffmpeg', 'core');
  const dest = join(PUBLIC, 'ffmpeg');
  const { version } = JSON.parse(await readFile(join(src, 'package.json'), 'utf8'));
  const stamp = join(dest, 'VERSION');
  if ((await readFile(stamp, 'utf8').catch(() => '')) === version) return;
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  await cp(join(src, 'dist', 'esm', 'ffmpeg-core.js'), join(dest, 'ffmpeg-core.js'));
  await pipeline(createReadStream(join(src, 'dist', 'esm', 'ffmpeg-core.wasm')), createGzip({ level: 9 }), createWriteStream(join(dest, 'ffmpeg-core.wasm.gz')));
  await writeFile(stamp, version);
}

async function copyClang() {
  const src = join(MODULES, '@yowasp', 'clang');
  const dest = join(PUBLIC, 'clang');
  const { version } = JSON.parse(await readFile(join(src, 'package.json'), 'utf8'));
  const stamp = join(dest, 'VERSION');
  if ((await readFile(stamp, 'utf8').catch(() => '')) === version) return;
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  for (const file of await readdir(join(src, 'gen'))) {
    if (file === 'llvm.core.wasm' || file.endsWith('.tar')) await pipeline(createReadStream(join(src, 'gen', file)), createGzip({ level: 9 }), createWriteStream(join(dest, `${file}.gz`)));
    else if (/\.(js|wasm)$/.test(file)) await cp(join(src, 'gen', file), join(dest, file));
  }
  await writeFile(stamp, version);
}

await copyPdfjs();
await copyTesseract();
await copyMediapipe();
await copyOnnxruntime();
await copyOnnxruntimeWebgpu();
await copyPyodide();
await copyFfmpeg();
await copyClang();
console.log('copied vendor assets to public/pdfjs/, public/tesseract/, public/mediapipe/, public/onnxruntime/, public/onnxruntime-webgpu/, public/pyodide/, public/ffmpeg/ and public/clang/');
