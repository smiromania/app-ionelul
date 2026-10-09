/** Excel number formats: enough of them to show cells the way Excel does (numbers, percents, currency, dates). */

const BUILT_IN = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
  14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm',
  37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 49: '@',
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const formatCodeOf = (id, custom) => custom.get(id) ?? BUILT_IN[id] ?? 'General';

/** Splits a format into sections on `;`, leaving quoted text alone. */
function sections(code) {
  const out = [];
  let current = '';
  let quoted = false;
  for (const char of code) {
    if (char === '"') quoted = !quoted;
    if (char === ';' && !quoted) {
      out.push(current);
      current = '';
    } else current += char;
  }
  out.push(current);
  return out;
}

/** Format tokens: literals (text), placeholders and date parts. */
function tokenize(pattern) {
  const tokens = [];
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '"') {
      const end = pattern.indexOf('"', i + 1);
      tokens.push({ lit: pattern.slice(i + 1, end === -1 ? undefined : end) });
      i = end === -1 ? pattern.length : end;
    } else if (c === '\\' || c === '_') {
      tokens.push({ lit: c === '_' ? ' ' : (pattern[i + 1] ?? '') });
      i += 1;
    } else if (c === '*') {
      i += 1;
    } else if (c === '[') {
      const end = pattern.indexOf(']', i);
      const body = pattern.slice(i + 1, end === -1 ? undefined : end);
      i = end === -1 ? pattern.length : end;
      const currency = /^\$([^-\]]*)/.exec(body);
      if (currency) tokens.push({ lit: currency[1] });
      else if (/^[hms]+$/i.test(body)) tokens.push({ elapsed: body.toLowerCase() });
    } else {
      const run = /^(?:[ymdhs]+|AM\/PM|A\/P|E[+-]|[0#?.,]+|.)/i.exec(pattern.slice(i))[0];
      tokens.push({ raw: run });
      i += run.length - 1;
    }
  }
  return tokens;
}

const isDateTokens = (tokens) => tokens.some((t) => t.raw && /^(?:[ymdhs]+|AM\/PM|A\/P)$/i.test(t.raw)) && !tokens.some((t) => t.raw && /^[0#?]/.test(t.raw));

function formatDate(serial, tokens, date1904) {
  const ms = Math.round((serial - (date1904 ? 24107 : 25569)) * 86400000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const Y = d.getUTCFullYear();
  const M = d.getUTCMonth();
  const D = d.getUTCDate();
  const H = d.getUTCHours();
  const mi = d.getUTCMinutes();
  const s = d.getUTCSeconds();
  const pad = (n) => String(n).padStart(2, '0');
  const ampm = tokens.some((t) => t.raw && /^(AM\/PM|A\/P)$/i.test(t.raw));
  return tokens
    .map((token, i) => {
      if (token.lit !== undefined) return token.lit;
      if (token.elapsed) return String(Math.floor(serial * 24));
      const raw = token.raw;
      const lower = raw.toLowerCase();
      if (/^y+$/.test(lower)) return lower.length <= 2 ? pad(Y % 100) : String(Y);
      if (/^d+$/.test(lower)) return lower.length === 1 ? String(D) : lower.length === 2 ? pad(D) : lower.length === 3 ? DAYS[d.getUTCDay()].slice(0, 3) : DAYS[d.getUTCDay()];
      if (/^m+$/.test(lower)) {
        // "m" right after hours or before seconds means minutes, not months.
        const prev = tokens.slice(0, i).reverse().find((t) => t.raw && /^[a-z]+$/i.test(t.raw));
        const next = tokens.slice(i + 1).find((t) => t.raw && /^[a-z]+$/i.test(t.raw));
        const minutes = (prev && /^h+$/i.test(prev.raw)) || (next && /^s+$/i.test(next.raw));
        if (minutes) return lower.length === 1 ? String(mi) : pad(mi);
        return lower.length === 1 ? String(M + 1) : lower.length === 2 ? pad(M + 1) : lower.length === 3 ? MONTHS[M].slice(0, 3) : MONTHS[M];
      }
      if (/^h+$/.test(lower)) {
        const hour = ampm ? H % 12 || 12 : H;
        return lower.length === 1 ? String(hour) : pad(hour);
      }
      if (/^s+$/.test(lower)) return lower.length === 1 ? String(s) : pad(s);
      if (/^(am\/pm|a\/p)$/i.test(raw)) return H < 12 ? 'AM' : 'PM';
      return raw;
    })
    .join('');
}

function formatNumeric(value, tokens) {
  const eAt = tokens.findIndex((t) => t.raw && /^E[+-]$/i.test(t.raw));
  const placeholders = (eAt === -1 ? tokens : tokens.slice(0, eAt)).filter((t) => t.raw && /^[0#?.,]+$/.test(t.raw)).map((t) => t.raw).join('');
  const percent = tokens.filter((t) => t.raw === '%').length;
  const scientific = tokens.some((t) => t.raw && /^E[+-]$/i.test(t.raw));
  let n = value * 100 ** percent;
  const dot = placeholders.indexOf('.');
  const decimals = dot === -1 ? 0 : placeholders.slice(dot + 1).replace(/[^0#?]/g, '').length;
  const integerPart = dot === -1 ? placeholders : placeholders.slice(0, dot);
  const grouping = integerPart.includes(',');
  const minInt = (integerPart.match(/0/g) ?? []).length;
  // Trailing commas (not between digits) divide by a thousand each.
  const trailing = /[0#?](,+)$/.exec(integerPart);
  if (trailing) n /= 1000 ** trailing[1].length;
  let text;
  if (scientific) {
    const [mantissa, exponent] = Math.abs(n).toExponential(decimals).split('e');
    text = `${n < 0 ? '-' : ''}${mantissa}E${Number(exponent) < 0 ? '-' : '+'}${String(Math.abs(Number(exponent))).padStart(2, '0')}`;
  } else {
    text = Math.abs(n).toFixed(decimals);
    let [int, frac] = text.split('.');
    int = int.padStart(minInt, '0');
    if (minInt === 0 && int === '0' && decimals > 0) int = '';
    if (grouping) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (frac !== undefined) frac = frac.replace(/0+$/, (zeros) => (placeholders.slice(dot + 1).slice(frac.length - zeros.length, frac.length).includes('0') ? zeros : ''));
    text = frac ? `${int}.${frac}` : int;
    if (n < 0 && Number(text.replace(/,/g, '')) !== 0) text = `-${text}`;
  }
  let placed = false;
  return tokens
    .map((token) => {
      if (token.lit !== undefined) return token.lit;
      if (/^[0#?.,]+$/.test(token.raw)) {
        if (placed) return '';
        placed = true;
        return text;
      }
      if (/^E[+-]$/i.test(token.raw)) return '';
      return token.raw;
    })
    .join('');
}

/** The text Excel would show for a numeric cell. */
export function formatNumber(value, code, date1904 = false) {
  if (!code || /^general$/i.test(code)) {
    if (Number.isInteger(value) && Math.abs(value) < 1e11) return String(value);
    const text = String(Number(value.toPrecision(10)));
    return text;
  }
  const parts = sections(code).map((section) => section.replace(/\[(?:red|green|blue|black|white|cyan|magenta|yellow|color\d+)\]/gi, '').replace(/\[[<>=]+[^\]]*\]/g, ''));
  let section = parts[0];
  let number = value;
  if (value < 0 && parts.length > 1) {
    section = parts[1];
    number = Math.abs(value);
  } else if (value === 0 && parts.length > 2) section = parts[2];
  const tokens = tokenize(section);
  if (tokens.some((t) => t.raw === '@')) return tokens.map((t) => (t.raw === '@' ? String(value) : (t.lit ?? t.raw))).join('');
  if (isDateTokens(tokens) || tokens.some((t) => t.elapsed)) return formatDate(number, tokens, date1904);
  return formatNumeric(number, tokens);
}
