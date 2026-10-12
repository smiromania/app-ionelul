/**
 * OCR with Tesseract.js, fully self-hosted (worker, engine and language data
 * are copied into public/tesseract/ by scripts/copy-vendor-assets.js), so a
 * scanned document never leaves the device.
 */
import { OEM, createWorker } from 'tesseract.js';

const BASE = '/tesseract';

/** Languages shipped in public/tesseract/lang (see scripts/copy-vendor-assets.js). */
export const OCR_LANGUAGES = ['eng', 'ron', 'deu', 'fra', 'spa', 'ita', 'hun', 'por', 'nld', 'pol', 'ces', 'bul', 'ukr', 'tur'];

/** Tesseract renders best at about 300 DPI; also the size words are mapped from. */
export const OCR_DPI = 300;

/**
 * @param {string} languages  One or more of OCR_LANGUAGES joined with '+', e.g. 'eng+ron'.
 * @param {(progress: number) => void} [onProgress]  0-1 within the current page.
 */
export function createOcr(languages, onProgress) {
  return createWorker(languages.split('+'), OEM.LSTM_ONLY, {
    workerPath: `${BASE}/worker.min.js`,
    corePath: `${BASE}/core`,
    langPath: `${BASE}/lang`,
    // Same-origin worker: no blob: indirection needed.
    workerBlobURL: false,
    logger: (message) => {
      if (message.status === 'recognizing text') onProgress?.(message.progress);
    },
  });
}

export { recognize } from './ocrText';
