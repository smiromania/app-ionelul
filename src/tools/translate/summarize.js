/**
 * Extractive summary: the sentences that best stand for the whole text, in
 * their original order. Sentences are compared by the words they share
 * (TF-IDF, common words left out) and ranked like web pages are by links
 * (TextRank): a sentence similar to many others is central. Works in any
 * language, needs no model and changes no wording.
 */
import { STOPWORDS } from './languages';

const STOP = new Set(Object.values(STOPWORDS).flatMap((list) => list.split(' ')));

export function sentences(text, language = 'en') {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(language, { granularity: 'sentence' }) : null;
  return text
    .split(/\n\s*\n|\n(?=[-•*\d])/)
    .flatMap((block) => (segmenter ? [...segmenter.segment(block.replace(/\s*\n\s*/g, ' '))].map((part) => part.segment) : block.split(/(?<=[.!?…])\s+/)))
    .map((sentence) => sentence.trim())
    .filter((sentence) => (sentence.match(/[\p{L}\d]+/gu) ?? []).length >= 4);
}

/**
 * The `share` (0-1) of sentences that best summarise `text`, at least one,
 * in reading order.
 */
export function summarize(text, { share = 0.25, language = 'en' } = {}) {
  const list = sentences(text, language);
  if (list.length <= 2) return list;
  const words = list.map((sentence) => (sentence.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((word) => word.length > 2 && !STOP.has(word)));
  const df = new Map();
  for (const bag of words) for (const word of new Set(bag)) df.set(word, (df.get(word) ?? 0) + 1);
  const vectors = words.map((bag) => {
    const tf = new Map();
    for (const word of bag) tf.set(word, (tf.get(word) ?? 0) + 1);
    const vector = new Map();
    let norm = 0;
    for (const [word, count] of tf) {
      const weight = count * Math.log(list.length / df.get(word));
      vector.set(word, weight);
      norm += weight * weight;
    }
    return { vector, norm: Math.sqrt(norm) || 1 };
  });
  const n = list.length;
  const sim = Array.from({ length: n }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let dot = 0;
      for (const [word, weight] of vectors[i].vector) dot += weight * (vectors[j].vector.get(word) ?? 0);
      sim[i][j] = sim[j][i] = dot / (vectors[i].norm * vectors[j].norm);
    }
  }
  const out = sim.map((row) => row.reduce((sum, value) => sum + value, 0) || 1);
  let rank = new Float32Array(n).fill(1 / n);
  for (let iteration = 0; iteration < 40; iteration++) {
    const next = new Float32Array(n).fill(0.15 / n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (sim[j][i]) next[i] += (0.85 * rank[j] * sim[j][i]) / out[j];
    rank = next;
  }
  // A small nudge for the opening sentences, which usually set the topic.
  const scored = list.map((sentence, i) => ({ i, score: rank[i] * (1 + 0.3 / (1 + i)) }));
  const count = Math.max(1, Math.round(n * share));
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.i - b.i)
    .map(({ i }) => list[i]);
}
