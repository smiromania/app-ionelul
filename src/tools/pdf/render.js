/**
 * pdf.js wrapper: opening PDFs and drawing pages to canvases (thumbnails,
 * PDF -> image export, and rasterizing for strong compression).
 *
 * Loaded with a dynamic import from the page so pdf.js (and its worker) are
 * only fetched once someone actually opens the PDF tools.
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Copied into public/ by scripts/copy-pdfjs-assets.js. */
const ASSETS = '/pdfjs';

/** pdf.js v6 frees a document through its loading task, not the document. */
const loadingTasks = new WeakMap();

export class PasswordError extends Error {
  constructor(incorrect) {
    super(incorrect ? 'Incorrect password' : 'Password required');
    this.name = 'PasswordError';
    this.incorrect = incorrect;
  }
}

/**
 * @param {Uint8Array} bytes  Not consumed: pdf.js gets a copy, since it
 *   transfers the buffer to its worker.
 * @param {string} [password]
 */
export async function openPdf(bytes, password) {
  try {
    const task = pdfjs.getDocument({
      data: bytes.slice(),
      password,
      cMapUrl: `${ASSETS}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${ASSETS}/standard_fonts/`,
      wasmUrl: `${ASSETS}/wasm/`,
      iccUrl: `${ASSETS}/iccs/`,
      enableXfa: false,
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

/** Releases a document opened with openPdf (worker memory, caches). */
export function closePdf(doc) {
  return loadingTasks.get(doc)?.destroy();
}

/** Title/author/subject/keywords from the document info dictionary. */
export async function readMetadata(doc) {
  const { info } = await doc.getMetadata();
  return {
    title: info?.Title ?? '',
    author: info?.Author ?? '',
    subject: info?.Subject ?? '',
    keywords: info?.Keywords ?? '',
  };
}

/**
 * Renders one page (0-based) to a canvas, including any extra rotation.
 *
 * @param {object} options
 * @param {number} [options.maxSize]  Fit the longest side to this many px.
 * @param {number} [options.dpi]      Or render at this resolution.
 * @param {number} [options.rotation] Extra clockwise rotation in degrees.
 */
export async function renderPage(doc, index, { maxSize, dpi, rotation = 0 }) {
  const page = await doc.getPage(index + 1);
  const angle = (page.rotate + rotation) % 360;
  const base = page.getViewport({ scale: 1, rotation: angle });
  const scale = dpi ? dpi / 72 : maxSize / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale, rotation: angle });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;
  page.cleanup();
  return canvas;
}
