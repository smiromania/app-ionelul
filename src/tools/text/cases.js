/**
 * Case conversions and cleanups for the case converter. Upper/lower casing
 * uses the page locale, so Romanian and Turkish letters map correctly.
 */

/** Short words left lowercase inside Title Case (unless first or last). */
const SMALL_WORDS = {
  en: new Set('a an and as at but by for from in into nor of on onto or over per so the to up via vs with yet'.split(' ')),
  ro: new Set('a al ale cu de din după dupa fără fara în in între intre la lui pe pentru prin sau spre și si sub un o'.split(' ')),
};

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

const upperFirst = (word, locale) => word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);

/** Splits identifiers and phrases into words: "helloWorld_foo-bar" -> hello, World, foo, bar. */
function codeWords(text) {
  return (
    text
      .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
      .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** Applies `fn` to each line, keeping line breaks, for the code cases. */
const perLine = (text, fn) => text.split('\n').map((line) => (line.trim() ? fn(line) : line)).join('\n');

export const CASES = {
  upper: (t, l) => t.toLocaleUpperCase(l),
  lower: (t, l) => t.toLocaleLowerCase(l),
  sentence: (t, l) =>
    t
      .toLocaleLowerCase(l)
      .replace(/(^\s*|[.!?…]\s+|\n\s*)(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase(l))
      // A lone "i" is a word in English.
      .replace(/(?<![\p{L}\p{N}])i(?![\p{L}\p{N}])/gu, l === 'en' ? 'I' : 'i'),
  title: (t, l) => {
    const small = SMALL_WORDS[l] ?? SMALL_WORDS.en;
    return t
      .split('\n')
      .map((line) => {
        const matches = [...line.matchAll(WORD)];
        let out = line.toLocaleLowerCase(l);
        matches.forEach((m, i) => {
          const word = m[0].toLocaleLowerCase(l);
          const edge = i === 0 || i === matches.length - 1;
          const afterColon = i > 0 && /[:.!?]\s*$/.test(line.slice(0, m.index));
          const next = !edge && !afterColon && small.has(word) ? word : upperFirst(word, l);
          out = out.slice(0, m.index) + next + out.slice(m.index + word.length);
        });
        return out;
      })
      .join('\n');
  },
  capitalize: (t, l) => t.toLocaleLowerCase(l).replace(WORD, (w) => upperFirst(w, l)),
  inverse: (t, l) =>
    [...t].map((ch) => (ch === ch.toLocaleUpperCase(l) ? ch.toLocaleLowerCase(l) : ch.toLocaleUpperCase(l))).join(''),
  alternating: (t, l) => {
    let i = 0;
    return [...t].map((ch) => (/\p{L}/u.test(ch) ? (i++ % 2 ? ch.toLocaleUpperCase(l) : ch.toLocaleLowerCase(l)) : ch)).join('');
  },
  camel: (t, l) =>
    perLine(t, (line) =>
      codeWords(line)
        .map((w, i) => (i === 0 ? w.toLocaleLowerCase(l) : upperFirst(w.toLocaleLowerCase(l), l)))
        .join(''),
    ),
  pascal: (t, l) => perLine(t, (line) => codeWords(line).map((w) => upperFirst(w.toLocaleLowerCase(l), l)).join('')),
  snake: (t, l) => perLine(t, (line) => codeWords(line).map((w) => w.toLocaleLowerCase(l)).join('_')),
  constant: (t, l) => perLine(t, (line) => codeWords(line).map((w) => w.toLocaleUpperCase(l)).join('_')),
  kebab: (t, l) => perLine(t, (line) => codeWords(line).map((w) => w.toLocaleLowerCase(l)).join('-')),
  dot: (t, l) => perLine(t, (line) => codeWords(line).map((w) => w.toLocaleLowerCase(l)).join('.')),
};

export const CLEANUPS = {
  trim: (t) => t.split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).join('\n'),
  blankLines: (t) => t.replace(/\n[ \t]*(\n[ \t]*)+/g, '\n\n').replace(/^\s+|\s+$/g, ''),
  joinLines: (t) => t.replace(/\s*\r?\n\s*/g, ' ').trim(),
  // PDF copies break lines mid-sentence: keep paragraph breaks, join the rest.
  unwrap: (t) => t.replace(/([^\n])\r?\n(?!\s*\n)(?=\S)/g, (_, ch) => (ch === '-' ? '' : `${ch} `)),
  smartQuotes: (t) => t.replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...'),
  sortLines: (t, l) => t.split('\n').sort((a, b) => a.localeCompare(b, l)).join('\n'),
  dedupeLines: (t) => [...new Set(t.split('\n'))].join('\n'),
  reverseLines: (t) => t.split('\n').reverse().join('\n'),
};
