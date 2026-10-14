/**
 * Name, organization and place finding in a Web Worker, with a multilingual
 * BERT fine-tuned for NER on ten languages (Xenova/bert-base-multilingual-
 * cased-ner-hrl, AFL-3.0 / Apache-2.0 base). 8-bit weights, ~180 MB from the
 * Hugging Face hub, downloaded once and cached by the browser; it also works
 * well on Romanian, Polish, Czech and the rest of the app's languages.
 *
 * Messages in:  { type: 'find', id, text }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', id, done, total }
 *               { type: 'result', id, entities: [{ start, end, label: 'PER' | 'ORG' | 'LOC', score }] }
 *               { type: 'error', id, message }
 */
import { env, pipeline } from '@huggingface/transformers';

export const MODEL = 'Xenova/bert-base-multilingual-cased-ner-hrl';

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

/** BERT reads at most 512 word pieces; ~1000 characters stays well under that in any language. */
const CHUNK = 1000;
const MIN_SCORE = 0.5;

const files = new Map();
const progress_callback = (event) => {
  if (event.status !== 'progress' || !event.total) return;
  files.set(event.file, [event.loaded, event.total]);
  let loaded = 0;
  let total = 0;
  for (const [l, t] of files.values()) {
    loaded += l;
    total += t;
  }
  self.postMessage({ type: 'download', loaded, total });
};

let loading = null;
function load() {
  loading ??= pipeline('token-classification', MODEL, { dtype: 'q8', device: 'wasm', progress_callback }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Pieces of at most CHUNK characters, cut at paragraph, sentence or word ends. */
function chunks(text) {
  const out = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + CHUNK);
    if (end < text.length) {
      const window = text.slice(start, end);
      const cut = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. '), window.lastIndexOf('; '));
      end = start + (cut > CHUNK / 3 ? cut + 1 : Math.max(window.lastIndexOf(' '), CHUNK / 2));
    }
    out.push([start, end]);
    start = end;
  }
  return out;
}

/**
 * Court papers write names in capitals (POPESCU ION), which the model, trained
 * on ordinary text, mostly misses; "Popescu Ion" it knows. Same length, so
 * offsets carry over.
 */
const softenCapitals = (text) =>
  text.replace(/\p{Lu}{2,}(?:[-'’]\p{Lu}+)*/gu, (word) =>
    [...word].map((char, i) => (i === 0 || char.toLowerCase().length !== 1 ? char : char.toLowerCase())).join(''),
  );

/** Word pieces back to character offsets, then B-/I- tags into entities. */
function entitiesOf(text, tokens, offset) {
  const out = [];
  let cursor = 0;
  let current = null;
  for (const token of tokens) {
    const piece = token.word.replace(/^##/, '');
    if (token.word === '[UNK]' || !piece) continue;
    const at = text.indexOf(piece, cursor);
    if (at === -1 || at - cursor > 40) continue;
    const start = at;
    const end = at + piece.length;
    cursor = end;
    const [tag, label] = token.entity === 'O' ? ['O', null] : token.entity.split('-');
    const continues = token.word.startsWith('##') && current && start === current.end;
    if (continues) {
      current.end = end;
      continue;
    }
    if (tag === 'O' || token.score < MIN_SCORE) {
      current = null;
      continue;
    }
    if (tag === 'I' && current?.label === label && start - current.end <= 2) {
      current.end = end;
      current.scores.push(token.score);
      continue;
    }
    current = { start, end, label, scores: [token.score] };
    out.push(current);
  }
  return out.map(({ start, end, label, scores }) => ({
    start: start + offset,
    end: end + offset,
    label,
    score: scores.reduce((a, b) => a + b, 0) / scores.length,
  }));
}

async function find(id, text) {
  const ner = await load();
  const pieces = chunks(text);
  const entities = [];
  for (let i = 0; i < pieces.length; i++) {
    const [start, end] = pieces[i];
    const piece = softenCapitals(text.slice(start, end));
    if (/\p{L}/u.test(piece)) {
      const tokens = await ner(piece, { ignore_labels: [] });
      entities.push(...entitiesOf(piece, tokens, start));
    }
    self.postMessage({ type: 'progress', id, done: i + 1, total: pieces.length });
  }
  return entities;
}

self.addEventListener('message', async ({ data }) => {
  try {
    if (data.type === 'find') self.postMessage({ type: 'result', id: data.id, entities: await find(data.id, data.text) });
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
