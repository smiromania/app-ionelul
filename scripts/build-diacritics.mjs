/**
 * Builds public/data/diacritics-ro.json: for each word written without
 * diacritics, the spellings it most likely stands for, most likely first
 * ("ca": "că|ca"). One-off; the output is committed.
 *
 *   npm i --no-save nspell dictionary-ro
 *   curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/ro/ro_50k.txt
 *   node scripts/build-diacritics.mjs ro_50k.txt public/data/diacritics-ro.json
 *
 * Counts come from subtitles, where many lines are typed without diacritics,
 * so a plain spelling's count is inflated. The share typed without them is
 * measured on words whose plain spelling isn't a real word (hunspell), and
 * subtracted from real plain words before comparing. Spellings under 8% of
 * a word's uses are dropped; more than one left means the word is ambiguous.
 */
import nspell from 'nspell';
import dictionary from 'dictionary-ro';
import { readFileSync, writeFileSync } from 'fs';
const spell = nspell(dictionary);
const comma = (w) => w.replace(/ş/g, 'ș').replace(/ţ/g, 'ț').replace(/Ş/g, 'Ș').replace(/Ţ/g, 'Ț');
const strip = (w) => w.replace(/[ăâ]/g, 'a').replace(/î/g, 'i').replace(/ș/g, 's').replace(/ț/g, 't');
const counts = new Map();
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  const [raw, n] = line.trim().split(' ');
  if (!raw || !/^[a-zăâîșțşţ]+$/.test(raw)) continue;
  const w = comma(raw);
  counts.set(w, (counts.get(w) ?? 0) + Number(n));
}
const groups = new Map();
for (const [w, n] of counts) {
  const k = strip(w);
  if (!groups.has(k)) groups.set(k, new Map());
  groups.get(k).set(w, n);
}
// Proper nouns (Brașov, România) are only valid capitalised.
const valid = (w) => spell.correct(w) || spell.correct(w[0].toUpperCase() + w.slice(1));
// Share of words typed without diacritics: from words whose plain form is not a real word.
const ratios = [];
for (const [k, forms] of groups) {
  const plain = forms.get(k) ?? 0;
  const diac = [...forms].filter(([w]) => w !== k).reduce((a, [, n]) => a + n, 0);
  if (diac >= 2000 && plain > 0 && !valid(k)) ratios.push(plain / diac);
}
ratios.sort((a, b) => a - b);
const r = ratios[Math.floor(ratios.length / 2)];
console.log('ratio samples', ratios.length, 'median r', r.toFixed(3));
const out = {};
let ambiguous = 0;
for (const [k, forms] of groups) {
  const diacForms = [...forms].filter(([w, n]) => w !== k && n >= 3 && valid(w));
  if (!diacForms.length) continue;
  const diac = diacForms.reduce((a, [, n]) => a + n, 0);
  const cands = diacForms.map(([w, n]) => [w, n]);
  if (forms.has(k) && valid(k)) cands.push([k, Math.max(0, forms.get(k) - r * diac)]);
  const total = cands.reduce((a, [, n]) => a + n, 0);
  const kept = cands.filter(([, n]) => n / total >= 0.08).sort((a, b) => b[1] - a[1]);
  if (!kept.length || (kept.length === 1 && kept[0][0] === k)) continue;
  if (kept.length > 1) ambiguous++;
  out[k] = kept.map(([w]) => w).join('|');
}
const json = JSON.stringify(out);
writeFileSync(process.argv[3], json);
console.log('entries', Object.keys(out).length, 'ambiguous', ambiguous, 'bytes', json.length);
