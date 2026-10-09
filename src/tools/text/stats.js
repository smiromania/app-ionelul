/**
 * Text statistics for the word counter. Words are runs of letters/digits
 * (apostrophes and hyphens inside a word keep it whole: "don't", "într-o").
 */

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const SENTENCE_END = /[.!?…]+(?=\s|$)/gu;

/** Words that say nothing about the topic, skipped in the keyword list. */
const STOPWORDS = new Set(
  (
    'a an and are as at be but by for from has have he her his i if in into is it its me my no not of on or our she so ' +
    'that the their them then there these they this to us was we were what when which who will with you your ' +
    'about after all also any can could do does did had how just more most other out over some such than too up very would ' +
    'și si în in la de pe cu că ca să sa nu din pentru este e sunt a al ai ale o un una unei unui lui le lor ce care cum dar ' +
    'mai se ne te mă ma îi ii îl il am ai au fi fost era sau ori dacă daca după dupa până pana prin spre între intre fără fara ' +
    'iar deci doar tot toate toți toti acest această aceasta acesta aceste acești acel acea acei acele el ea ei ele eu tu noi voi ' +
    'm-am s-a s-au l-am într-o într-un dintr-o dintr-un'
  ).split(' '),
);

/** Limits worth showing a gauge for, in characters. */
export const LIMITS = [
  { id: 'title', max: 60 },
  { id: 'meta', max: 160 },
  { id: 'tweet', max: 280 },
  { id: 'sms', max: 160 },
];

/** GSM-7 basic set: an SMS that fits it holds 160 characters, otherwise 70. */
const GSM7 = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

export function smsInfo(text) {
  const gsm = GSM7.test(text);
  // Extended characters take two slots.
  const length = gsm ? [...text].reduce((n, ch) => n + ('^{}\\[~]|€'.includes(ch) ? 2 : 1), 0) : [...text].length;
  const single = gsm ? 160 : 70;
  const multi = gsm ? 153 : 67;
  const parts = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi);
  return { gsm, length, parts, perPart: parts > 1 ? multi : single };
}

export function textStats(text) {
  const words = text.match(WORD) ?? [];
  const chars = [...text].length;
  const noSpaces = [...text.replace(/\s/g, '')].length;
  const trimmed = text.trim();
  const sentences = trimmed ? (trimmed.match(SENTENCE_END)?.length ?? 0) + (/[.!?…]$/.test(trimmed) ? 0 : 1) : 0;
  const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter((p) => p.trim()).length : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;
  const letters = words.reduce((n, w) => n + [...w].length, 0);

  const freq = new Map();
  for (const word of words) {
    const key = word.toLocaleLowerCase();
    if (key.length < 3 || STOPWORDS.has(key) || /^\d+$/.test(key)) continue;
    freq.set(key, (freq.get(key) ?? 0) + 1);
  }
  const keywords = [...freq]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([word, count]) => ({ word, count, density: words.length ? (count / words.length) * 100 : 0 }));

  const longest = words.reduce((best, w) => ([...w].length > [...best].length ? w : best), '');
  const unique = new Set(words.map((w) => w.toLocaleLowerCase())).size;

  return {
    words: words.length,
    chars,
    noSpaces,
    sentences,
    paragraphs,
    lines,
    unique,
    longest,
    avgWord: words.length ? letters / words.length : 0,
    avgSentence: sentences ? words.length / sentences : 0,
    // Silent reading ~238 words/min, speaking ~150 (Brysbaert 2019; common speech rates).
    readingSeconds: Math.round((words.length / 238) * 60),
    speakingSeconds: Math.round((words.length / 150) * 60),
    keywords,
  };
}
