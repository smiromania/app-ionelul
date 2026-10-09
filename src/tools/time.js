/** Unix timestamp and time zone maths on top of Intl (no tz database is bundled: the browser's is used). */

const FALLBACK_ZONES = ['UTC', 'Europe/London', 'Europe/Bucharest', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney'];

export function supportedZones() {
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : FALLBACK_ZONES;
  return zones.includes('UTC') ? zones : ['UTC', ...zones];
}

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const formatters = new Map();
function partsFormatter(zone) {
  if (!formatters.has(zone)) {
    formatters.set(
      zone,
      new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    );
  }
  return formatters.get(zone);
}

/** Wall-clock parts of an instant in a zone. */
export function zoneParts(ms, zone) {
  const out = {};
  for (const { type, value } of partsFormatter(zone).formatToParts(new Date(ms))) if (type !== 'literal') out[type] = Number(value);
  return out;
}

/** Offset of a zone from UTC at an instant, in minutes (east is positive). */
export function offsetMinutes(ms, zone) {
  const p = zoneParts(ms, zone);
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000);
}

export function offsetLabel(minutes) {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const h = String(Math.floor(abs / 60)).padStart(2, '0');
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

const pad = (n, size = 2) => String(n).padStart(size, '0');

/** `YYYY-MM-DD HH:mm:ss` of an instant in a zone. */
export function formatWall(ms, zone) {
  const p = zoneParts(ms, zone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

/** Value for <input type="datetime-local" step="1">. */
export const toInputValue = (ms, zone) => formatWall(ms, zone).replace(' ', 'T');

/** Reads a datetime-local value as wall time in `zone`; the instant in ms, or null. */
export function fromInputValue(value, zone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map((x) => Number(x ?? 0));
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  let ms = guess - offsetMinutes(guess, zone) * 60000;
  // Near a daylight-saving change the first guess can be an hour off.
  const again = guess - offsetMinutes(ms, zone) * 60000;
  if (again !== ms) ms = again;
  return Number.isFinite(ms) ? ms : null;
}

/** A pasted number as milliseconds: seconds (≤ 11 digits), milliseconds, microseconds or nanoseconds. */
export function timestampToMs(text, unit = 'auto') {
  const clean = text.trim().replace(/[\s_,]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const n = Number(clean);
  const digits = clean.replace(/^-/, '').split('.')[0].length;
  const chosen = unit === 'auto' ? (digits <= 11 ? 's' : digits <= 14 ? 'ms' : digits <= 17 ? 'us' : 'ns') : unit;
  const ms = { s: n * 1000, ms: n, us: n / 1000, ns: n / 1e6 }[chosen];
  return Math.abs(ms) <= 8.64e15 ? { ms: Math.round(ms), unit: chosen } : null;
}

export function relative(ms, nowMs, locale) {
  const diff = (ms - nowMs) / 1000;
  const units = [
    ['year', 31557600],
    ['month', 2629800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of units) if (Math.abs(diff) >= size) return format.format(Math.round(diff / size), unit);
  return format.format(Math.round(diff), 'second');
}

/** Whole calendar days between two instants as seen in two zones (target minus source). */
export function dayShift(ms, sourceZone, targetZone) {
  const a = zoneParts(ms, sourceZone);
  const b = zoneParts(ms, targetZone);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);
}
