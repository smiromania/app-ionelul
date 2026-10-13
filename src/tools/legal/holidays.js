/**
 * Public holidays (days courts and offices are closed) for the deadline
 * calculator, computed for any year: fixed dates, days counted from Easter
 * (Western or Orthodox) and "nth weekday of a month" rules.
 *
 * National days only: regional ones (German Länder, Spanish communities,
 * US states) and one-off bridge days are left to the custom days off.
 * Dates are 'YYYY-MM-DD' strings, so time zones never shift a day.
 */

const pad = (n) => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** A 'YYYY-MM-DD' date as a UTC Date (midnight), and back. */
export const toDate = (value) => new Date(`${value}T00:00:00Z`);
export const fromDate = (date) => iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
export const addDays = (value, n) => {
  const date = toDate(value);
  date.setUTCDate(date.getUTCDate() + n);
  return fromDate(date);
};
/** 0 = Sunday ... 6 = Saturday. */
export const weekday = (value) => toDate(value).getUTCDay();

/** Western (Gregorian) Easter Sunday: the anonymous Gregorian algorithm. */
export function westernEaster(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

/** Orthodox Easter Sunday: Meeus's Julian algorithm, moved to the Gregorian calendar (+13 days in 1900-2099). */
export function orthodoxEaster(year) {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  const shift = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  return addDays(iso(year, month, day), shift);
}

/** The nth (1-based; -1 = last) given weekday of a month. */
function nthWeekday(year, month, dow, n) {
  if (n > 0) {
    const first = weekday(iso(year, month, 1));
    return iso(year, month, 1 + ((dow - first + 7) % 7) + (n - 1) * 7);
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = weekday(iso(year, month, lastDay));
  return iso(year, month, lastDay - ((last - dow + 7) % 7));
}

/** A holiday on a weekend moves to the next weekday not already a holiday (UK, Ireland, Bulgaria). */
function substitute(days) {
  const out = new Set(days);
  for (const day of [...days].sort()) {
    const dow = weekday(day);
    if (dow !== 0 && dow !== 6) continue;
    let next = addDays(day, 1);
    while ([0, 6].includes(weekday(next)) || out.has(next)) next = addDays(next, 1);
    out.add(next);
  }
  return out;
}

/** US federal: Saturday holidays are observed on Friday, Sunday ones on Monday. */
function observedUs(days) {
  const out = new Set(days);
  for (const day of days) {
    if (weekday(day) === 6) out.add(addDays(day, -1));
    if (weekday(day) === 0) out.add(addDays(day, 1));
  }
  return out;
}

const fixed = (year, list) => list.map(([m, d]) => iso(year, m, d));
const fromEaster = (easter, offsets) => offsets.map((n) => addDays(easter, n));

/** Country code -> (year) => Set of 'YYYY-MM-DD'. */
const COUNTRIES = {
  // Codul muncii, art. 139.
  RO: (y) => {
    const easter = orthodoxEaster(y);
    return new Set([
      ...fixed(y, [[1, 1], [1, 2], [1, 24], [5, 1], [8, 15], [11, 30], [12, 1], [12, 25], [12, 26]]),
      ...(y >= 2024 ? fixed(y, [[1, 6], [1, 7]]) : []),
      ...(y >= 2017 ? fixed(y, [[6, 1]]) : []),
      ...fromEaster(easter, [...(y >= 2018 ? [-2] : []), 0, 1, 49, 50]),
    ]);
  },
  // Labour Code, art. 154: a holiday on a weekend gives the next working day off (Easter days excepted).
  BG: (y) =>
    new Set([...substitute(fixed(y, [[1, 1], [3, 3], [5, 1], [5, 6], [5, 24], [9, 6], [9, 22], [12, 24], [12, 25], [12, 26]])), ...fromEaster(orthodoxEaster(y), [-2, -1, 0, 1])]),
  DE: (y) => new Set([...fixed(y, [[1, 1], [5, 1], [10, 3], [12, 25], [12, 26]]), ...fromEaster(westernEaster(y), [-2, 1, 39, 50])]),
  AT: (y) => new Set([...fixed(y, [[1, 1], [1, 6], [5, 1], [8, 15], [10, 26], [11, 1], [12, 8], [12, 25], [12, 26]]), ...fromEaster(westernEaster(y), [1, 39, 50, 60])]),
  FR: (y) => new Set([...fixed(y, [[1, 1], [5, 1], [5, 8], [7, 14], [8, 15], [11, 1], [11, 11], [12, 25]]), ...fromEaster(westernEaster(y), [1, 39, 50])]),
  BE: (y) => new Set([...fixed(y, [[1, 1], [5, 1], [7, 21], [8, 15], [11, 1], [11, 11], [12, 25]]), ...fromEaster(westernEaster(y), [1, 39, 50])]),
  // Algemene termijnenwet, art. 3.
  NL: (y) => {
    const kingsDay = weekday(iso(y, 4, 27)) === 0 ? iso(y, 4, 26) : iso(y, 4, 27);
    return new Set([...fixed(y, [[1, 1], [5, 5], [12, 25], [12, 26]]), kingsDay, ...fromEaster(westernEaster(y), [-2, 0, 1, 39, 49, 50])]);
  },
  ES: (y) => new Set([...fixed(y, [[1, 1], [1, 6], [5, 1], [8, 15], [10, 12], [11, 1], [12, 6], [12, 8], [12, 25]]), ...fromEaster(westernEaster(y), [-2])]),
  IT: (y) => new Set([...fixed(y, [[1, 1], [1, 6], [4, 25], [5, 1], [6, 2], [8, 15], [11, 1], [12, 8], [12, 25], [12, 26]]), ...fromEaster(westernEaster(y), [0, 1])]),
  PT: (y) => new Set([...fixed(y, [[1, 1], [4, 25], [5, 1], [6, 10], [8, 15], [10, 5], [11, 1], [12, 1], [12, 8], [12, 25]]), ...fromEaster(westernEaster(y), [-2, 0, 60])]),
  PL: (y) =>
    new Set([
      ...fixed(y, [[1, 1], [1, 6], [5, 1], [5, 3], [8, 15], [11, 1], [11, 11], [12, 25], [12, 26]]),
      ...(y >= 2025 ? fixed(y, [[12, 24]]) : []),
      ...fromEaster(westernEaster(y), [0, 1, 49, 60]),
    ]),
  CZ: (y) => new Set([...fixed(y, [[1, 1], [5, 1], [5, 8], [7, 5], [7, 6], [9, 28], [10, 28], [11, 17], [12, 24], [12, 25], [12, 26]]), ...fromEaster(westernEaster(y), [-2, 1])]),
  SK: (y) => new Set([...fixed(y, [[1, 1], [1, 6], [5, 1], [5, 8], [7, 5], [8, 29], [9, 15], [11, 1], [11, 17], [12, 24], [12, 25], [12, 26]]), ...fromEaster(westernEaster(y), [-2, 1])]),
  HU: (y) => new Set([...fixed(y, [[1, 1], [3, 15], [5, 1], [8, 20], [10, 23], [11, 1], [12, 25], [12, 26]]), ...fromEaster(westernEaster(y), [-2, 0, 1, 49, 50])]),
  // England and Wales bank holidays.
  GB: (y) => {
    const easter = westernEaster(y);
    return new Set([
      ...substitute(fixed(y, [[1, 1]])),
      ...substitute(fixed(y, [[12, 25], [12, 26]])),
      ...fromEaster(easter, [-2, 1]),
      nthWeekday(y, 5, 1, 1),
      nthWeekday(y, 5, 1, -1),
      nthWeekday(y, 8, 1, -1),
    ]);
  },
  IE: (y) => {
    const brigid = weekday(iso(y, 2, 1)) === 5 ? iso(y, 2, 1) : nthWeekday(y, 2, 1, 1);
    return new Set([
      ...substitute(fixed(y, [[1, 1], [3, 17], [12, 25], [12, 26]])),
      ...(y >= 2023 ? [brigid] : []),
      ...fromEaster(westernEaster(y), [1]),
      nthWeekday(y, 5, 1, 1),
      nthWeekday(y, 6, 1, 1),
      nthWeekday(y, 8, 1, 1),
      nthWeekday(y, 10, 1, -1),
    ]);
  },
  // Federal holidays (5 U.S.C. 6103), as observed.
  US: (y) =>
    observedUs([
      ...fixed(y, [[1, 1], [7, 4], [11, 11], [12, 25]]),
      ...(y >= 2021 ? fixed(y, [[6, 19]]) : []),
      // Observed on Friday 31 December when New Year's Day is a Saturday.
      ...(weekday(iso(y + 1, 1, 1)) === 6 ? [iso(y + 1, 1, 1)] : []),
      nthWeekday(y, 1, 1, 3),
      nthWeekday(y, 2, 1, 3),
      nthWeekday(y, 5, 1, -1),
      nthWeekday(y, 9, 1, 1),
      nthWeekday(y, 10, 1, 2),
      nthWeekday(y, 11, 4, 4),
    ]),
};

export const HOLIDAY_COUNTRIES = Object.keys(COUNTRIES);

const cache = new Map();
/** Public holidays of `country` in `year` ('' or unknown: none). */
export function holidaysOf(country, year) {
  if (!COUNTRIES[country]) return new Set();
  const key = `${country}${year}`;
  if (!cache.has(key)) cache.set(key, COUNTRIES[country](year));
  return cache.get(key);
}

/**
 * Whether courts are closed on `day`: a Saturday, Sunday, public holiday of
 * `country`, or one of `extra` (custom days off).
 */
export function isClosed(day, country, extra = new Set()) {
  const dow = weekday(day);
  return dow === 0 || dow === 6 || extra.has(day) || holidaysOf(country, Number(day.slice(0, 4))).has(day);
}
