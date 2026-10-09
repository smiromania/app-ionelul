/** Ready-made patterns; the labels live in the copy under `presets`. */
export const PRESETS = {
  email: { pattern: String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`, flags: 'gi' },
  url: { pattern: String.raw`https?:\/\/[^\s/$.?#].[^\s]*`, flags: 'gi' },
  phoneRo: { pattern: String.raw`(?:\+40|0040|0)7\d{2}[\s.-]?\d{3}[\s.-]?\d{3}`, flags: 'g' },
  date: { pattern: String.raw`(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\d|3[01])`, flags: 'g' },
  hex: { pattern: String.raw`#(?:[0-9a-f]{3}){1,2}\b`, flags: 'gi' },
  ip: { pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b`, flags: 'g' },
};

export const FLAGS = ['g', 'i', 'm', 's', 'u', 'y', 'd'];

/** Token cheat sheet: [token, key into the copy's `cheat`]. */
export const CHEAT = [
  ['.', 'any'],
  ['\\d  \\w  \\s', 'classes'],
  ['[abc]  [^abc]  [a-z]', 'sets'],
  ['^  $  \\b', 'anchors'],
  ['*  +  ?  {n,m}', 'quantifiers'],
  ['*?  +?', 'lazy'],
  ['(abc)  (?:abc)', 'groups'],
  ['(?<name>abc)', 'named'],
  ['a|b', 'alternation'],
  ['(?=a)  (?!a)  (?<=a)  (?<!a)', 'lookaround'],
  ['$1  $<name>  $&', 'replace'],
];
