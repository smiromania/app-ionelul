/**
 * Regular expressions written for you, without AI: worked out from examples
 * of what should (and should not) match, or picked from a library of common
 * patterns, or built from a format such as DD.MM.YYYY or AA 99 AAA.
 *
 * From examples: each example is cut into runs of one kind of character
 * (digits, upper or lower case letters, spaces) and single symbols. The
 * examples are lined up run by run (a longest common subsequence, so a run
 * missing from some examples becomes optional) and each run becomes a class
 * with a count, e.g. "RO49 AAAA" -> RO\d{2} [A-Z]{4}. This is done at four
 * levels of generality, from "exactly these shapes" to "anything of roughly
 * this form", and every candidate is checked against all the examples.
 */

/** How specific each candidate is, from the strictest to the loosest. */
export const LEVELS = ['exact', 'balanced', 'general', 'loose'];
const MAX_LIST = 30;

const escape = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const escapeInClass = (ch) => (/[\\\]^-]/.test(ch) ? `\\${ch}` : ch);
const isAscii = (text) => /^[\x20-\x7e]*$/.test(text);

function charKind(ch) {
  if (/\d/.test(ch)) return 'digit';
  if (/\p{Lu}/u.test(ch)) return 'upper';
  if (/\p{Ll}/u.test(ch)) return 'lower';
  if (/\p{L}/u.test(ch)) return 'alpha';
  if (/\s/.test(ch)) return 'space';
  return 'sym';
}

/** What each level turns a character kind into; 'sym' stays a literal unless the level groups punctuation. */
const LEVEL_KIND = {
  exact: (kind) => kind,
  balanced: (kind) => (kind === 'upper' || kind === 'lower' ? 'alpha' : kind),
  general: (kind) => (kind === 'upper' || kind === 'lower' || kind === 'alpha' || kind === 'digit' ? 'word' : kind),
  loose: (kind) => (kind === 'upper' || kind === 'lower' || kind === 'alpha' || kind === 'digit' ? 'word' : kind === 'sym' ? 'punct' : kind),
};

/** Runs of one kind; symbols are one token each, so "--" stays two literals. */
function tokenize(text, level) {
  const tokens = [];
  for (const ch of text) {
    const kind = LEVEL_KIND[level](charKind(ch));
    const last = tokens[tokens.length - 1];
    if (kind !== 'sym' && last?.kind === kind) last.text += ch;
    else tokens.push({ kind, text: ch });
  }
  return tokens;
}

const keyOf = (token) => (token.kind === 'sym' ? `sym:${token.text}` : token.kind);

/**
 * Lines up example number `index` with the slots so far: a slot remembers the
 * text each example has there (`texts`) and which examples have it (`who`).
 */
function align(slots, tokens, index) {
  const n = slots.length;
  const m = tokens.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = slots[i].key === keyOf(tokens[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const merged = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && slots[i].key === keyOf(tokens[j])) {
      merged.push({ ...slots[i], texts: [...slots[i].texts, tokens[j].text], who: [...slots[i].who, index] });
      i++;
      j++;
    } else if (j >= m || (i < n && lcs[i + 1][j] >= lcs[i][j + 1])) {
      merged.push(slots[i++]);
    } else {
      merged.push({ key: keyOf(tokens[j]), kind: tokens[j].kind, texts: [tokens[j].text], who: [index] });
      j++;
    }
  }
  return merged;
}

/** Symbols that take turns at one spot ("12.05" and "31/12") become one set, [./], instead of two optional literals. */
function mergeSymbols(slots, total) {
  const out = [];
  for (let i = 0; i < slots.length; i++) {
    const run = [slots[i]];
    while (slots[i].kind === 'sym' && slots[i + run.length]?.kind === 'sym' && run.length < 8) run.push(slots[i + run.length]);
    const who = run.flatMap((slot) => slot.who);
    if (run.length > 1 && run.every((slot) => slot.who.length < total) && new Set(who).size === who.length && who.length === total) {
      out.push({ key: 'punct', kind: 'punct', texts: run.flatMap((slot) => slot.texts), who });
      i += run.length - 1;
    } else out.push(slots[i]);
  }
  return out;
}

function classFor(slot, unicode) {
  const all = slot.texts.join('');
  switch (slot.kind) {
    case 'digit':
      return '\\d';
    case 'upper':
      return unicode ? '\\p{Lu}' : '[A-Z]';
    case 'lower':
      return unicode ? '\\p{Ll}' : '[a-z]';
    case 'alpha':
      return unicode ? '\\p{L}' : '[A-Za-z]';
    case 'word':
      return unicode ? '[\\p{L}\\d]' : '[A-Za-z0-9]';
    case 'space':
      return /^ +$/.test(all) ? ' ' : '\\s';
    case 'punct': {
      const chars = [...new Set(all)];
      return chars.length === 1 ? escape(chars[0]) : `[${chars.map(escapeInClass).join('')}]`;
    }
    default:
      return escape(slot.texts[0]);
  }
}

function quantifier(min, max, loose) {
  if (loose) return min === 0 ? '*' : '+';
  if (min === max) return min === 1 ? '' : `{${min}}`;
  // "{0,1}" reads better as "?".
  return min === 0 && max === 1 ? '?' : `{${min},${max}}`;
}

/**
 * A slot as regex source: on the strict levels, a literal when every example
 * has the same text there; otherwise a class with a count, or "+" on the
 * loosest level. A slot some examples lack can be left out (count from 0).
 */
function slotSource(slot, level, unicode, total) {
  const optional = slot.who.length < total;
  if (slot.kind === 'sym') return `${escape(slot.texts[0])}${optional ? '?' : ''}`;
  const strict = level === 'exact' || level === 'balanced';
  if (strict && !optional && slot.kind !== 'space' && slot.texts.every((text) => text === slot.texts[0])) return escape(slot.texts[0]);
  const lengths = slot.texts.map((text) => [...text].length);
  return `${classFor(slot, unicode)}${quantifier(optional ? 0 : Math.min(...lengths), Math.max(...lengths), level === 'loose')}`;
}

const WORDY = new Set(['digit', 'upper', 'lower', 'alpha', 'word']);

function slotsFor(examples, level) {
  let slots = tokenize(examples[0], level).map((token) => ({ key: keyOf(token), kind: token.kind, texts: [token.text], who: [0] }));
  examples.slice(1).forEach((example, i) => (slots = align(slots, tokenize(example, level), i + 1)));
  return mergeSymbols(slots, examples.length);
}

/** The part every example starts (or ends) with as one run, e.g. "RO" in RO49…, kept literal on the looser levels too. */
function constantEnd(examples, last) {
  const slots = slotsFor(examples, 'exact');
  const slot = last ? slots[slots.length - 1] : slots[0];
  if (!slot || slot.kind === 'space' || slot.who.length < examples.length || slots.length < 2) return '';
  return slot.texts.every((text) => text === slot.texts[0]) ? slot.texts[0] : '';
}

function build(examples, level) {
  const unicode = !examples.every(isAscii);
  const total = examples.length;
  const loose = level === 'general' || level === 'loose';
  const prefix = loose ? constantEnd(examples, false) : '';
  const suffix = loose ? constantEnd(examples, true) : '';
  const middles = examples.map((text) => text.slice(prefix.length, text.length - suffix.length));
  const slots = middles.some(Boolean) ? slotsFor(middles, level).filter((slot) => slot.texts.some(Boolean)) : [];
  const source = escape(prefix) + slots.map((slot) => slotSource(slot, level, unicode, total)).join('') + escape(suffix);
  // Word edges keep a match found in a text from starting or ending inside a longer word (ASCII only: \\b ignores other letters).
  const edge = (slot, literal, at) => !unicode && (literal ? /\w/.test(literal.at(at)) : Boolean(slot) && slot.who.length === total && WORDY.has(slot.kind));
  return { source, unicode, start: edge(slots[0], prefix, 0), end: edge(slots[slots.length - 1], suffix, -1) };
}

function wrap({ source, start, end }, whole) {
  if (whole) return `^${source}$`;
  return `${start ? '\\b' : ''}${source}${end ? '\\b' : ''}`;
}

/** How a regex fares on the examples: which should-match ones it matches and which should-not ones it lets through. */
export function check(pattern, flags, positives, negatives, whole) {
  let regex;
  try {
    regex = new RegExp(pattern, flags.replace('g', ''));
  } catch {
    return null;
  }
  const full = (text) => {
    const found = regex.exec(text);
    return Boolean(found) && found.index === 0 && found[0].length === text.length;
  };
  const matched = positives.map((text) => (whole ? regex.test(text) : full(text)));
  const leaked = negatives.map((text) => regex.test(text));
  return { matched, leaked, ok: matched.every(Boolean) && !leaked.some(Boolean) };
}

const lines = (text) => [...new Set(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];

/**
 * Candidate regexes for the examples, strictest first, each checked against
 * them. `whole`: the pattern must match a whole line (^…$) rather than
 * somewhere in a text.
 * @returns {Array<{ level, pattern, flags, matched: boolean[], leaked: boolean[], ok: boolean, recommended: boolean }>}
 */
export function fromExamples(positiveText, negativeText = '', { whole = true } = {}) {
  const positives = lines(positiveText);
  const negatives = lines(negativeText);
  if (!positives.length) return [];
  const candidates = [];
  const seen = new Set();
  const add = (level, built) => {
    const pattern = wrap(built, whole);
    if (seen.has(pattern)) return;
    seen.add(pattern);
    const flags = built.unicode ? 'u' : '';
    const result = check(pattern, flags, positives, negatives, whole);
    if (result) candidates.push({ level, pattern, flags, ...result });
  };
  for (const level of LEVELS) add(level, build(positives, level));
  if (positives.length <= MAX_LIST) {
    const list = [...positives].sort((a, b) => b.length - a.length).map(escape);
    add('list', { source: list.length > 1 ? `(?:${list.join('|')})` : list[0], unicode: !positives.every(isAscii) });
  }
  // Balanced keeps the kinds of characters of the examples (digits stay digits) and is the
  // usual fit; Exact when Balanced lets a should-not example through (or is the same regex).
  const passing = candidates.filter((c) => c.ok && c.level !== 'list');
  const pick = passing.find((c) => c.level === 'balanced') ?? passing.find((c) => c.level === 'exact');
  const best = pick ?? candidates.find((c) => c.ok);
  return candidates.map((c) => ({ ...c, recommended: c === best }));
}

/**
 * Common patterns. `words` are extra search terms that read the same in
 * every language (abbreviations, formats); the names are in the copy.
 */
export const LIBRARY = [
  { id: 'email', pattern: String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}`, sample: 'ana.pop@example.ro', words: 'email e-mail mail @' },
  { id: 'url', pattern: String.raw`https?:\/\/[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/[^\s]*)?`, sample: 'https://app.ionelul.com/regex-generator', words: 'url http https link web www' },
  { id: 'domain', pattern: String.raw`\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}\b`, flags: 'i', sample: 'ionelul.com', words: 'domain dns host' },
  { id: 'ipv4', pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b`, sample: '192.168.1.10', words: 'ip ipv4' },
  { id: 'ipv6', pattern: String.raw`(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}:|::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}`, flags: 'i', sample: '2001:db8::1', words: 'ip ipv6' },
  { id: 'mac', pattern: String.raw`\b[0-9A-F]{2}(?:[:-][0-9A-F]{2}){5}\b`, flags: 'i', sample: '3C:52:82:1A:FF:07', words: 'mac' },
  { id: 'phoneRo', pattern: String.raw`(?:\+40\s?|0040\s?|0)[237]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}`, sample: '+40 721 234 567', words: 'ro +40 07 gsm' },
  { id: 'phoneIntl', pattern: String.raw`\+[1-9]\d{6,14}`, sample: '+447911123456', words: 'e164 + intl' },
  { id: 'cnp', pattern: String.raw`\b[1-9]\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:0[1-9]|[1-4]\d|5[0-2]|99)\d{4}\b`, sample: '1960101123456', words: 'cnp ro' },
  { id: 'cui', pattern: String.raw`\b(?:RO)?\s?[1-9]\d{1,9}\b`, sample: 'RO18547290', words: 'cui cif vat tva ro' },
  { id: 'iban', pattern: String.raw`\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b`, sample: 'DE89 3704 0044 0532 0130 00', words: 'iban' },
  { id: 'ibanRo', pattern: String.raw`\bRO\d{2}\s?[A-Z]{4}(?:\s?[A-Z0-9]{4}){4}\b`, sample: 'RO49 AAAA 1B31 0075 9384 0000', words: 'iban ro' },
  { id: 'plateRo', pattern: String.raw`\b(?:B\s?\d{2,3}|(?:AB|AR|AG|BC|BH|BN|BT|BV|BR|BZ|CS|CL|CJ|CT|CV|DB|DJ|GL|GR|GJ|HR|HD|IL|IS|IF|MM|MH|MS|NT|OT|PH|SM|SJ|SB|SV|TR|TM|TL|VS|VL|VN)\s?\d{2})\s?[A-Z]{3}\b`, sample: 'CJ 12 ABC', words: 'ro auto' },
  { id: 'postalRo', pattern: String.raw`\b\d{6}\b`, sample: '400001', words: 'zip ro' },
  { id: 'dateIso', pattern: String.raw`\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b`, sample: '2026-10-13', words: 'iso yyyy-mm-dd 8601' },
  { id: 'dateDmy', pattern: String.raw`\b(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-]\d{4}\b`, sample: '13.10.2026', words: 'dd.mm.yyyy dd/mm/yyyy' },
  { id: 'dateMdy', pattern: String.raw`\b(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/\d{4}\b`, sample: '10/13/2026', words: 'mm/dd/yyyy us' },
  { id: 'time24', pattern: String.raw`\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b`, sample: '18:45', words: 'hh:mm 24h' },
  { id: 'time12', pattern: String.raw`\b(?:0?[1-9]|1[0-2]):[0-5]\d\s?[AaPp][Mm]\b`, sample: '6:45 PM', words: 'am pm 12h' },
  { id: 'integer', pattern: String.raw`[-+]?\b\d+\b`, sample: '-42', words: 'int' },
  { id: 'decimal', pattern: String.raw`[-+]?\b\d+(?:[.,]\d+)?\b`, sample: '3,14', words: 'float' },
  { id: 'money', pattern: String.raw`\b\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})?\s?(?:lei|RON|EUR|€)|(?:€|\$)\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?`, sample: '1.250,00 lei', words: 'ron eur usd € $ lei' },
  { id: 'percent', pattern: String.raw`[-+]?\b\d+(?:[.,]\d+)?\s?%`, sample: '19%', words: '%' },
  { id: 'hexColor', pattern: String.raw`#(?:[0-9a-f]{3,4}){1,2}\b`, flags: 'i', sample: '#c6ff00', words: 'hex css #' },
  { id: 'rgbColor', pattern: String.raw`rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)`, sample: 'rgb(198, 255, 0)', words: 'rgb rgba css' },
  { id: 'uuid', pattern: String.raw`\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b`, flags: 'i', sample: '123e4567-e89b-42d3-a456-426614174000', words: 'uuid guid' },
  { id: 'card', pattern: String.raw`\b(?:\d{4}[\s-]?){3}\d{1,7}\b`, sample: '4111 1111 1111 1111', words: 'visa mastercard' },
  { id: 'isbn', pattern: String.raw`\b(?:97[89][\s-]?)?\d{1,5}[\s-]?\d{1,7}[\s-]?\d{1,7}[\s-]?[\dX]\b`, sample: '978-973-46-1234-5', words: 'isbn' },
  { id: 'username', pattern: String.raw`^[a-z0-9_.-]{3,20}$`, flags: 'i', sample: 'ionel_99', words: 'user login' },
  { id: 'password', pattern: String.raw`^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,}$`, sample: 'Parol4!sigura', words: 'password' },
  { id: 'hashtag', pattern: String.raw`#[\p{L}\d_]+`, flags: 'u', sample: '#vacanta', words: '#' },
  { id: 'mention', pattern: String.raw`@[\w.]{2,30}`, sample: '@ionel', words: '@' },
  { id: 'htmlTag', pattern: String.raw`<\/?([a-z][a-z0-9-]*)\b[^>]*>`, flags: 'i', sample: '<a href="/">', words: 'html xml < >' },
  { id: 'markdownLink', pattern: String.raw`\[([^\]]+)\]\(([^)\s]+)\)`, sample: '[app](https://app.ionelul.com)', words: 'markdown md' },
  { id: 'semver', pattern: String.raw`\bv?\d+\.\d+\.\d+(?:-[\w.]+)?(?:\+[\w.]+)?\b`, sample: 'v1.2.3', words: 'semver' },
  { id: 'slug', pattern: String.raw`^[a-z0-9]+(?:-[a-z0-9]+)*$`, sample: 'regex-generator', words: 'slug' },
  { id: 'fileExt', pattern: String.raw`\.(?:jpe?g|png|webp|gif|pdf|docx?|xlsx?)$`, flags: 'i', sample: 'poza.jpg', words: 'jpg png pdf docx' },
  { id: 'duplicateWord', pattern: String.raw`\b(\p{L}+)\s+\1\b`, flags: 'iu', sample: 'the the', words: '' },
  { id: 'trailingSpace', pattern: String.raw`[ \t]+$`, flags: 'm', sample: 'text   ', words: '' },
  { id: 'coordinates', pattern: String.raw`[-+]?(?:[1-8]?\d(?:\.\d+)?|90(?:\.0+)?),\s*[-+]?(?:180(?:\.0+)?|(?:1[0-7]\d|[1-9]?\d)(?:\.\d+)?)`, sample: '44.4268, 26.1025', words: 'gps lat lng' },
];

const fold = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/**
 * Library patterns that fit a description, best first. `names` maps each id
 * to its name in the page's language and English, which are searched too.
 */
export function searchLibrary(query, names) {
  const terms = fold(query).split(/[\s,;]+/).filter((term) => term.length > 1 || /[@#%$€+]/.test(term));
  if (!terms.length) return LIBRARY;
  const scored = LIBRARY.map((entry) => {
    const name = fold(names[entry.id] ?? '');
    const words = fold(`${entry.id} ${entry.words}`).split(/\s+/);
    let score = 0;
    for (const term of terms) {
      if (words.includes(term)) score += 3;
      else if (name.split(/[^\p{L}\d]+/u).some((word) => word.startsWith(term) || (term.length > 3 && term.startsWith(word) && word.length > 3))) score += 2;
      else if (name.includes(term) || words.some((word) => word.length > 2 && word.includes(term))) score += 1;
    }
    return { entry, score };
  });
  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.entry);
}

/** Format tokens, longest first so YYYY is read before YY. Case matters: MM is the month, mm the minutes. */
const MASK_TOKENS = [
  ['YYYY', String.raw`\d{4}`],
  ['yyyy', String.raw`\d{4}`],
  ['YY', String.raw`\d{2}`],
  ['yy', String.raw`\d{2}`],
  ['DD', String.raw`(?:0[1-9]|[12]\d|3[01])`],
  ['dd', String.raw`(?:0[1-9]|[12]\d|3[01])`],
  ['MM', String.raw`(?:0[1-9]|1[0-2])`],
  ['HH', String.raw`(?:[01]\d|2[0-3])`],
  ['hh', String.raw`(?:[01]\d|2[0-3])`],
  ['mm', String.raw`[0-5]\d`],
  ['ss', String.raw`[0-5]\d`],
  ['SS', String.raw`[0-5]\d`],
];
const MASK_CHARS = { 9: String.raw`\d`, '#': String.raw`\d`, A: '[A-Z]', a: '[a-z]', X: '[A-Z0-9]', x: '[A-Za-z0-9]', '?': '.' };

/** True when the text reads as a format (DD.MM.YYYY, AA-999, ###) rather than words. */
export function looksLikeMask(text) {
  const value = text.trim();
  if (!value || value.length > 60 || /\s{2,}/.test(value)) return false;
  if (/YYYY|yyyy|DD[^a-z]|[^A-Z]DD|HH:|hh:|:mm|:ss/.test(value) || /^(?:DD|dd)$/.test(value)) return true;
  // Only mask characters and separators, with at least one 9, # or A.
  return /^[9#AaXx?\\ ./:,_()+-]+$/.test(value) && /[9#]|A{2,}/.test(value);
}

/** A format such as DD.MM.YYYY or AA 99 AAA as a regex; a backslash makes the next character literal. Repeats are counted: 999 is \d{3}. */
export function fromMask(mask) {
  const parts = [];
  let i = 0;
  while (i < mask.length) {
    if (mask[i] === '\\' && i + 1 < mask.length) {
      parts.push({ source: escape(mask[i + 1]), key: null });
      i += 2;
      continue;
    }
    const token = MASK_TOKENS.find(([name]) => mask.startsWith(name, i));
    if (token) {
      parts.push({ source: token[1], key: null });
      i += token[0].length;
      continue;
    }
    const ch = mask[i];
    if (MASK_CHARS[ch]) {
      const last = parts[parts.length - 1];
      if (last?.key === ch) last.count++;
      else parts.push({ source: MASK_CHARS[ch], key: ch, count: 1 });
    } else parts.push({ source: ch === ' ' ? ' ' : escape(ch), key: null });
    i++;
  }
  return parts.map((part) => (part.count > 1 ? `${part.source}{${part.count}}` : part.source)).join('');
}
