/**
 * Turns the text to read into pieces the model can say in one go. A line
 * may start with a voice in square brackets, "[M2] Hello", which holds until
 * the next one; that makes dialogues. A sound such as <laugh> is a piece of its own.
 */
export const TAGS = ['laugh', 'breath', 'sigh'];
const TAG = new RegExp(`<(${TAGS.join('|')})>`, 'i');
const MARK = /^\s*\[([FM][1-5])\]\s*/i;

function split(text, max) {
  const out = [];
  let current = '';
  const push = (piece) => {
    if (current && current.length + piece.length + 1 > max) {
      out.push(current);
      current = '';
    }
    current = current ? `${current} ${piece}` : piece;
  };
  for (let sentence of text.split(/(?<=[.!?…。！？])\s+/)) {
    // A sentence too long for one go is cut at a comma or a space.
    while (sentence.length > max) {
      const at = Math.max(sentence.lastIndexOf(', ', max) + 1, 0) || Math.max(sentence.lastIndexOf(' ', max), 0) || max;
      push(sentence.slice(0, at).trim());
      sentence = sentence.slice(at).trim();
    }
    if (sentence.trim()) push(sentence.trim());
  }
  if (current) out.push(current);
  return out;
}

/** [{ voice, text }] and [{ voice, tag }] in reading order. */
export function parseScript(text, { voice, lang }) {
  const max = lang === 'ko' || lang === 'ja' ? 120 : 300;
  const parts = [];
  let speaker = voice;
  let paragraph = [];
  const flush = () => {
    const joined = paragraph.join(' ').trim();
    paragraph = [];
    // Splitting on a pattern with a group leaves the tags at the odd places.
    joined.split(TAG).forEach((piece, i) => {
      if (i % 2) parts.push({ voice: speaker, tag: piece.toLowerCase() });
      else {
        const words = i ? piece.replace(/^[\s,.;:!?…]+/, '') : piece;
        if (/[\p{L}\p{N}]/u.test(words)) for (const text of split(words, max)) parts.push({ voice: speaker, text });
      }
    });
  };
  for (const line of text.split('\n')) {
    const mark = line.match(MARK);
    if (mark || !line.trim()) flush();
    if (mark) speaker = mark[1].toUpperCase();
    const rest = mark ? line.slice(mark[0].length) : line;
    if (rest.trim()) paragraph.push(rest.trim());
  }
  flush();
  return parts;
}

const SWAPS = [
  [/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]+/gu, ''],
  [/[–‑—]/g, '-'],
  [/[“”„«»]/g, '"'],
  [/[‘’´`]/g, "'"],
  [/[_[\]|/#→←]/g, ' '],
  [/[♥☆♡©\\]/g, ''],
  [/ ([,.!?;:'])/g, '$1'],
  [/\s+/g, ' '],
];

/** The text as the model reads it: decomposed letters, plain punctuation, language tags. */
export function normalise(text, lang) {
  let out = text.normalize('NFKD');
  for (const [from, to] of SWAPS) out = out.replace(from, to);
  out = out.trim();
  if (!/[.!?;:,'")}…。」』】>]$/.test(out)) out += '.';
  return `<${lang}>${out}</${lang}>`;
}
