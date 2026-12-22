/**
 * Finding text on a page for redaction: matches inside PDF.js text items,
 * returned as boxes in fractions of the page as displayed.
 *
 * Matching is per text item (a run of text the PDF draws in one go), which
 * covers words, numbers, emails and most phrases; a phrase split across two
 * runs can be missed, so the UI still allows drawing boxes by hand.
 */

/** Built-in patterns for personal data. */
export const PATTERNS = {
  email: /[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}/gu,
  phone: /(?:\+?\d[\d\s().-]{7,}\d)/g,
  iban: /\b[A-Z]{2}\d{2}(?:\s?[A-Z\d]{4}){3,7}(?:\s?[A-Z\d]{1,4})?\b/g,
  cnp: /\b[1-8]\d{12}\b/g,
  card: /\b\d(?:[ -]?\d){12,18}\b/g,
};

const digitsOf = (text) => text.replace(/\D/g, '');

/** Luhn checksum, used by payment cards. */
function luhn(number) {
  let sum = 0;
  for (let i = 0; i < number.length; i++) {
    let d = Number(number[number.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Romanian CNP control digit (weights 279146358279). */
function validCnp(cnp) {
  const weights = '279146358279';
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(cnp[i]) * Number(weights[i]);
  const control = sum % 11 === 10 ? 1 : sum % 11;
  return control === Number(cnp[12]);
}

/** IBAN mod-97 check. */
function validIban(text) {
  const iban = text.replace(/\s/g, '');
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const value = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/** Drops pattern matches that only look right (dates as phones, random digit runs as cards). */
const VALIDATORS = {
  // International numbers start with +, national ones with 0 (07xx, 02xx...);
  // that rules out CNPs, card numbers, IBAN fragments and dates.
  phone: (text) => {
    const trimmed = text.trim();
    const count = digitsOf(trimmed).length;
    if (trimmed.startsWith('+')) return count >= 10 && count <= 13;
    return trimmed.startsWith('0') && count >= 9 && count <= 11;
  },
  card: (text) => {
    const digits = digitsOf(text);
    return digits.length >= 13 && digits.length <= 19 && luhn(digits);
  },
  cnp: validCnp,
  iban: validIban,
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds the matcher for a search: plain text (optionally whole word) or a pattern. */
export function makeMatcher({ query, caseSensitive, wholeWord, pattern }) {
  if (pattern) {
    const regex = new RegExp(PATTERNS[pattern].source, PATTERNS[pattern].flags);
    regex.validate = VALIDATORS[pattern];
    return regex;
  }
  if (!query.trim()) return null;
  const body = escapeRegExp(query.trim());
  return new RegExp(wholeWord ? `(?<![\\p{L}\\d])${body}(?![\\p{L}\\d])` : body, `gu${caseSensitive ? '' : 'i'}`);
}

/** Rough width of a character in a sans-serif font, for Node, which has no canvas. */
const roughWidth = (char) => (/[\s.,:;'|!iIjl]/.test(char) ? 0.28 : /[()[\]\-frt"]/.test(char) ? 0.34 : /[mwMW@%]/.test(char) ? 0.88 : /[A-Z]/.test(char) ? 0.69 : 0.55);
const roughContext = { measureText: (text) => ({ width: [...text].reduce((sum, char) => sum + roughWidth(char), 0) }) };

let measureContext = null;
/**
 * Where a substring starts and ends inside a text run, as fractions of the
 * run's width. Character counts are a poor guide in proportional fonts
 * ("i" vs "W"), so widths are measured with the run's font family.
 */
function spanFraction(text, start, end, fontFamily) {
  measureContext ??= typeof document === 'undefined' ? roughContext : document.createElement('canvas').getContext('2d');
  measureContext.font = `100px ${fontFamily || 'sans-serif'}`;
  const total = measureContext.measureText(text).width;
  if (!total) return [start / text.length, end / text.length];
  return [measureContext.measureText(text.slice(0, start)).width / total, measureContext.measureText(text.slice(0, end)).width / total];
}

/**
 * The box around characters `start`-`end` of a PDF.js text item, in
 * fractions of the page as displayed.
 *
 * @param {object} item        PDF.js text item (str, transform, width, height).
 * @param {string} fontFamily  From the text content's styles, for measuring.
 * @param {object} viewport    PDF.js viewport at scale 1 (rotation included).
 */
export function itemBox(item, fontFamily, viewport, start, end) {
  const [a, b, , d, e, f] = item.transform;
  const height = Math.hypot(item.transform[2], d) || item.height || 10;
  const [from, to] = spanFraction(item.str, start, end, fontFamily);
  const x0 = from * item.width;
  const x1 = to * item.width;
  // Along the text direction (handles rotated text as well).
  const ux = Math.hypot(a, b) ? a / Math.hypot(a, b) : 1;
  const uy = Math.hypot(a, b) ? b / Math.hypot(a, b) : 0;
  const pad = height * 0.15;
  // The match's four corners in PDF space: along the baseline from
  // start to end, from just below it (descenders) to the ascender line.
  const along = (t, up) => [e + ux * t - uy * up, f + uy * t + ux * up];
  const corners = [along(x0 - pad, -height * 0.3), along(x1 + pad, -height * 0.3), along(x1 + pad, height), along(x0 - pad, height)].map(([x, y]) =>
    viewport.convertToViewportPoint(x, y),
  );
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: left / viewport.width,
    y: top / viewport.height,
    w: (Math.max(...xs) - left) / viewport.width,
    h: (Math.max(...ys) - top) / viewport.height,
  };
}

/**
 * @param {object} page       PDF.js page
 * @param {number} rotation   Extra clockwise rotation applied in the workspace.
 * @param {RegExp} matcher    Global regex.
 * @returns {Promise<Array<{x,y,w,h}>>}
 */
export async function findOnPage(page, rotation, matcher) {
  const viewport = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
  const content = await page.getTextContent();
  const boxes = [];
  for (const item of content.items) {
    if (!item.str) continue;
    matcher.lastIndex = 0;
    for (const match of item.str.matchAll(matcher)) {
      if (matcher.validate && !matcher.validate(match[0])) continue;
      const fontFamily = content.styles[item.fontName]?.fontFamily;
      boxes.push({ ...itemBox(item, fontFamily, viewport, match.index, match.index + match[0].length), text: match[0] });
    }
  }
  return boxes;
}
