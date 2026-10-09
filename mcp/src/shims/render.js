/** Node version of src/tools/pdf/render.js: pdf.js legacy build, no canvas. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const ASSETS = pathToFileURL(root).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/legacy/build/pdf.worker.mjs`;

const loadingTasks = new WeakMap();

export class PasswordError extends Error {
  constructor(incorrect) {
    super(incorrect ? 'Incorrect password' : 'Password required');
    this.name = 'PasswordError';
    this.incorrect = incorrect;
  }
}

export async function openPdf(bytes, password) {
  try {
    const task = pdfjs.getDocument({
      data: bytes.slice(),
      password,
      cMapUrl: `${root}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${root}/standard_fonts/`,
      wasmUrl: `${root}/wasm/`,
      iccUrl: `${root}/iccs/`,
      enableXfa: false,
      verbosity: 0,
    });
    const doc = await task.promise;
    loadingTasks.set(doc, task);
    return doc;
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new PasswordError(error.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    }
    throw error;
  }
}

export function closePdf(doc) {
  return loadingTasks.get(doc)?.destroy();
}

export async function readMetadata(doc) {
  const { info } = await doc.getMetadata();
  return {
    title: info?.Title ?? '',
    author: info?.Author ?? '',
    subject: info?.Subject ?? '',
    keywords: info?.Keywords ?? '',
  };
}

export function renderPage() {
  throw new Error('Rendering pages is not available in the MCP server yet');
}
