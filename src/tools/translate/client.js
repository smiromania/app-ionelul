/**
 * Promise wrapper around the translation worker, and the cutting of text into
 * pieces the models handle well (one sentence each, never across lines).
 * Imported dynamically by the pages.
 */

/** Longest piece sent to a model, in characters. */
const MAX_CHUNK = 400;
/** Lines kept as they are: subtitle numbers and timings, bare numbers, URLs. */
const VERBATIM = /^\s*(\d+|WEBVTT.*|[\d:.,]+\s*-->\s*[\d:.,]+.*|https?:\/\/\S+)\s*$/;

/**
 * `text` cut into chunks, plus how to put the translated chunks back:
 * each line keeps its own chunks, so paragraphs and lists survive; blank
 * lines and subtitle numbers or timings stay as they are.
 */
export function toChunks(text, language = 'en') {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(language, { granularity: 'sentence' }) : null;
  const chunks = [];
  const lines = text.split('\n').map((line) => {
    if (!line.trim() || VERBATIM.test(line)) return line;
    const sentences = segmenter ? [...segmenter.segment(line)].map((part) => part.segment) : line.split(/(?<=[.!?…])\s+/);
    // One sentence per chunk: given two, the models sometimes drop one. Very long
    // sentences are cut at a comma or space near the limit.
    const ids = [];
    for (let sentence of sentences.map((part) => part.trim()).filter(Boolean)) {
      while (sentence.length > MAX_CHUNK) {
        const cut = Math.max(sentence.lastIndexOf(', ', MAX_CHUNK), sentence.lastIndexOf(' ', MAX_CHUNK), MAX_CHUNK / 2);
        ids.push(chunks.push(sentence.slice(0, cut + 1).trim()) - 1);
        sentence = sentence.slice(cut + 1).trim();
      }
      if (sentence) ids.push(chunks.push(sentence) - 1);
    }
    return ids;
  });
  return { chunks, lines };
}

/** The translated chunks laid out like the original lines. */
export const fromChunks = (translated, lines) => lines.map((ids) => (typeof ids === 'string' ? ids : ids.map((id) => translated[id]).join(' '))).join('\n');

export function createTranslator({ onDownload, onProgress } = {}) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;
  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') onDownload?.(data);
    else if (data.type === 'progress') onProgress?.(data);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data.chunks);
      else request?.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });
  return {
    /** @returns {Promise<string[]>} the chunks, translated through every step of the route */
    translate(chunks, steps) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'translate', id, chunks, steps });
      });
    },
    terminate() {
      worker.terminate();
      for (const request of pending.values()) request.reject(new Error('cancelled'));
      pending.clear();
    },
  };
}
