/**
 * Romanian diacritics: fix the old cedilla letters, remove diacritics, or
 * add them back word by word from a frequency table (public/data/README.md).
 */

const CEDILLA = { ş: 'ș', Ş: 'Ș', ţ: 'ț', Ţ: 'Ț' };
const STRIP = { ă: 'a', â: 'a', î: 'i', ș: 's', ț: 't', ş: 's', ţ: 't', Ă: 'A', Â: 'A', Î: 'I', Ș: 'S', Ț: 'T', Ş: 'S', Ţ: 'T' };

/** ş ţ (cedilla, wrong for Romanian) -> ș ț (comma below). */
export function fixCedilla(text) {
  let count = 0;
  const out = text.replace(/[şŞţŢ]/g, (ch) => {
    count++;
    return CEDILLA[ch];
  });
  return { text: out, count };
}

export function removeDiacritics(text) {
  let count = 0;
  const out = text.replace(/[ăâîșțşţĂÂÎȘȚŞŢ]/g, (ch) => {
    count++;
    return STRIP[ch];
  });
  return { text: out, count };
}

let table = null;
/** Loads the lookup table once (~200 KB, ~70 KB compressed). */
export async function loadTable() {
  if (!table) {
    const response = await fetch('/data/diacritics-ro.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    table = await response.json();
  }
  return table;
}

/** Copies the case pattern of `model` (lower, Upper first, ALL CAPS) onto `word`. */
function matchCase(model, word) {
  if (model.length > 1 && model === model.toLocaleUpperCase('ro') && model !== model.toLocaleLowerCase('ro')) {
    return word.toLocaleUpperCase('ro');
  }
  if (model[0] !== model[0].toLocaleLowerCase('ro')) return word[0].toLocaleUpperCase('ro') + word.slice(1);
  return word;
}

const TOKEN = /([\p{L}]+)|([^\p{L}]+)/gu;

/**
 * Splits text into tokens; each word gets its candidate spellings.
 * @returns {Array<{ text: string, options?: string[] }>}  options[0] is the
 *   original word, the rest are alternatives; `pick` is the suggested index.
 */
export function addDiacritics(text, lookup) {
  const tokens = [];
  for (const [, word, other] of text.matchAll(TOKEN)) {
    if (other) {
      tokens.push({ text: other });
      continue;
    }
    // Words that already have diacritics are left alone.
    const lower = word.toLocaleLowerCase('ro');
    const entry = /[ăâîșțşţ]/.test(lower) ? null : lookup[lower];
    if (!entry) {
      tokens.push({ text: word });
      continue;
    }
    const candidates = entry.split('|').map((form) => matchCase(word, form));
    const options = [word, ...candidates.filter((c) => c !== word)];
    const pick = options.indexOf(candidates[0]);
    tokens.push({ text: word, options, pick, ambiguous: candidates.length > 1 });
  }
  return tokens;
}
