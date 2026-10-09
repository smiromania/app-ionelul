/**
 * Checks a translation against the English reference:
 *   node scripts/check-locale.mjs de
 *
 * Errors (exit 1): missing or extra keys, a different type or array length,
 * placeholders like {n} or {name} not kept exactly. Warnings: SEO titles over
 * 65 characters or descriptions outside 100-170, and long strings left
 * identical to English (probably untranslated).
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const code = process.argv[2];
if (!code) {
  console.error('usage: node scripts/check-locale.mjs <locale>');
  process.exit(2);
}
const dir = join(import.meta.dirname, '..', 'src', 'i18n', 'locales');
const en = (await import(pathToFileURL(join(dir, 'en.js')))).default;
const target = (await import(pathToFileURL(join(dir, `${code}.js`)))).default;

const errors = [];
const warnings = [];
const placeholders = (s) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');
const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
// Strings that are legitimately the same in every language.
const SAME_OK = /^[\s\d\W]*$|^(PNG|JPG|PDF|SVG|WebP|AVIF|HEIC|TXT|SRT|VTT|JSON|CSS|SCSS|ZIP|HEX|ISBN|IBAN|BIC|GTIN|OCR|QR|EAN-?\d*|UPC-?[AE]?|Code \d+|GS1.*|ITF-14|PDF417|Aztec|Data Matrix|DPI|Wi-?Fi|SMS|Email|E-mail|Tailwind|OKLCH|MD5|SHA-.*|BLAKE3|CRC32)$/i;

function walk(ref, val, path) {
  if (val === undefined) {
    errors.push(`missing: ${path}`);
    return;
  }
  if (kind(ref) !== kind(val)) {
    errors.push(`type: ${path} is ${kind(val)}, expected ${kind(ref)}`);
    return;
  }
  if (Array.isArray(ref)) {
    if (ref.length !== val.length) errors.push(`length: ${path} has ${val.length} items, expected ${ref.length}`);
    ref.forEach((item, i) => walk(item, val[i], `${path}[${i}]`));
    return;
  }
  if (kind(ref) === 'object') {
    for (const key of Object.keys(ref)) walk(ref[key], val[key], `${path}.${key}`);
    for (const key of Object.keys(val)) if (!(key in ref)) errors.push(`extra: ${path}.${key}`);
    return;
  }
  if (typeof ref === 'string') {
    if (placeholders(ref) !== placeholders(val)) errors.push(`placeholders: ${path} has [${placeholders(val)}], expected [${placeholders(ref)}]`);
    if (val.trim() === '' && ref.trim() !== '') errors.push(`empty: ${path}`);
    if (ref.length > 25 && ref === val && !SAME_OK.test(ref)) warnings.push(`same as English: ${path}`);
  }
}

if (!target || kind(target) !== 'object' || !Object.keys(target).length) {
  console.error(`${code}.js has no strings (export default { ... })`);
  process.exit(1);
}
walk(en, target, code);

for (const [key, { title, description }] of Object.entries(target.seo?.tools ?? {})) {
  if (title.length > 65) warnings.push(`seo title ${key}: ${title.length} chars (keep ≤ 60-65)`);
  if (description.length < 100 || description.length > 170) warnings.push(`seo description ${key}: ${description.length} chars (aim 120-160)`);
}
if (target.seo?.home?.title?.length > 65) warnings.push(`seo home title: ${target.seo.home.title.length} chars`);

for (const w of warnings) console.log('warning:', w);
for (const e of errors) console.log('ERROR:', e);
console.log(`${code}: ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
