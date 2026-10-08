/**
 * OCR with Tesseract.js, fully self-hosted (worker, engine and language data
 * are copied into public/tesseract/ by scripts/copy-vendor-assets.js), so a
 * scanned document never leaves the device.
 */
import { OEM, createWorker } from 'tesseract.js';

const BASE = '/tesseract';

/** Tesseract renders best at about 300 DPI; also the size words are mapped from. */
export const OCR_DPI = 300;

/**
 * Confidence floors (0-100). Photos and drawings make Tesseract "read"
 * noise like "5 Fad - <= 5"; real text scores far higher, so low-confidence
 * words, and paragraphs that are mostly guesses, are dropped.
 */
const MIN_WORD_CONFIDENCE = 30;
const MIN_PARAGRAPH_CONFIDENCE = 55;

/**
 * @param {'eng' | 'ron' | 'eng+ron'} languages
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

/**
 * Recognizes one rendered page.
 *
 * @returns {Promise<{ text: string, width: number, height: number,
 *   lines: Array<{ text: string, bbox: object, words: Array<{ text: string, bbox: {x0,y0,x1,y1}, confidence: number }> }>,
 *   paragraphs: string[] }>}  Boxes are in canvas pixels.
 */
export async function recognize(worker, canvas) {
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
  const lines = [];
  const paragraphs = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      const allWords = (paragraph.lines ?? []).flatMap((line) => line.words ?? []);
      const average = allWords.reduce((sum, word) => sum + word.confidence, 0) / Math.max(1, allWords.length);
      if (average < MIN_PARAGRAPH_CONFIDENCE) continue;
      const paragraphLines = [];
      for (const line of paragraph.lines ?? []) {
        const words = (line.words ?? [])
          .filter((word) => word.text.trim() && word.confidence >= MIN_WORD_CONFIDENCE)
          .map((word) => ({ text: word.text, bbox: word.bbox, confidence: word.confidence }));
        if (!words.length) continue;
        const text = words.map((word) => word.text).join(' ');
        lines.push({ text, bbox: line.bbox, words });
        paragraphLines.push(text);
      }
      if (paragraphLines.length) paragraphs.push(paragraphLines.join(' ').replace(/-\s(?=\p{Ll})/gu, ''));
    }
  }
  return { text: data.text ?? '', width: canvas.width, height: canvas.height, lines, paragraphs };
}
