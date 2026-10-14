/**
 * Procedural deadlines: the last day an act can be done, by the counting
 * rules of a given law, with every step explained.
 *
 *   ro-civil      Codul de procedură civilă, art. 181-183: "zile libere", neither the
 *                 first nor the last day counts; weeks, months and years end on the
 *                 corresponding day; a closed last day moves to the next working day.
 *   ro-criminal   Codul de procedură penală, art. 269: the same counting.
 *   ro-custody    Codul de procedură penală, art. 271 (preventive measures): first and
 *                 last day both count, and nothing moves for holidays.
 *   ro-civil-code Codul civil, art. 2551-2553 (limitation and other substantive terms):
 *                 the first day does not count, the last one does; closed days move it.
 *   eu            Regulation (EEC, Euratom) No 1182/71: the first day does not count;
 *                 a closed last day moves to the next working day, and a period of two
 *                 days or more holds at least two working days.
 *   generic       Calendar days from the day after, or working days.
 *
 * Steps are { key, values } for the page (and the MCP server) to put in words.
 */
import { addDays, fromDate, holidaysOf, isClosed, toDate, weekday } from './holidays.js';

export const SYSTEMS = ['ro-civil', 'ro-criminal', 'ro-custody', 'ro-civil-code', 'eu', 'generic'];

/** Units each system counts in; working days only where the law speaks of them. */
export const UNITS = {
  'ro-civil': ['days', 'weeks', 'months', 'years'],
  'ro-criminal': ['days', 'weeks', 'months', 'years'],
  'ro-custody': ['days', 'months'],
  'ro-civil-code': ['days', 'weeks', 'months', 'years'],
  eu: ['days', 'workingDays', 'weeks', 'months', 'years'],
  generic: ['days', 'workingDays', 'weeks', 'months', 'years'],
};

/** Terms counted backwards ("at least 5 days before the hearing") exist in Romanian procedure. */
export const BACKWARD = ['ro-civil', 'ro-criminal'];

/** Romanian systems use Romanian holidays unless told otherwise. */
export const DEFAULT_COUNTRY = { 'ro-civil': 'RO', 'ro-criminal': 'RO', 'ro-custody': 'RO', 'ro-civil-code': 'RO' };

/**
 * Common terms, so nobody has to look up the article. `system` + `amount` + `unit`,
 * `from` says what starts it; the name is translated under deadlines.presets.<id>.
 */
export const PRESETS = [
  { id: 'appealCivil', system: 'ro-civil', amount: 30, unit: 'days' },
  { id: 'recourseCivil', system: 'ro-civil', amount: 30, unit: 'days' },
  { id: 'defence', system: 'ro-civil', amount: 25, unit: 'days' },
  { id: 'reply', system: 'ro-civil', amount: 10, unit: 'days' },
  { id: 'fixClaim', system: 'ro-civil', amount: 10, unit: 'days' },
  { id: 'enforcementChallenge', system: 'ro-civil', amount: 15, unit: 'days' },
  { id: 'annulmentChallenge', system: 'ro-civil', amount: 15, unit: 'days' },
  { id: 'revision', system: 'ro-civil', amount: 1, unit: 'months' },
  { id: 'paymentOrder', system: 'ro-civil', amount: 10, unit: 'days' },
  { id: 'interimAppeal', system: 'ro-civil', amount: 5, unit: 'days' },
  { id: 'feeReview', system: 'ro-civil', amount: 3, unit: 'days' },
  { id: 'appealCriminal', system: 'ro-criminal', amount: 10, unit: 'days' },
  { id: 'complaintProsecutor', system: 'ro-criminal', amount: 20, unit: 'days' },
  { id: 'complaintJudge', system: 'ro-criminal', amount: 20, unit: 'days' },
  { id: 'cassation', system: 'ro-criminal', amount: 30, unit: 'days' },
  { id: 'arrest', system: 'ro-custody', amount: 30, unit: 'days' },
  { id: 'judicialControl', system: 'ro-custody', amount: 60, unit: 'days' },
  { id: 'limitationGeneral', system: 'ro-civil-code', amount: 3, unit: 'years' },
  { id: 'limitationRealRights', system: 'ro-civil-code', amount: 10, unit: 'years' },
];

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** `n` months after `day`; the 31st becomes the month's last day where there is none. */
function addMonths(day, n) {
  const date = toDate(day);
  const total = date.getUTCMonth() + n;
  const year = date.getUTCFullYear() + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const last = daysInMonth(year, month + 1);
  const clamped = Math.min(date.getUTCDate(), last);
  return { day: fromDate(new Date(Date.UTC(year, month, clamped))), clamped: clamped !== date.getUTCDate() };
}

/** Why a day is closed: 'weekend', 'holiday' or 'custom'. */
function closedReason(day, country, extra) {
  if (extra.has(day)) return 'custom';
  if (holidaysOf(country, Number(day.slice(0, 4))).has(day)) return 'holiday';
  return [0, 6].includes(weekday(day)) ? 'weekend' : null;
}

/** Moves a closed day to the next (or, backwards, the previous) working day. */
function moveOff(day, country, extra, steps, direction = 1) {
  if (!isClosed(day, country, extra)) return day;
  const reason = closedReason(day, country, extra);
  let next = day;
  while (isClosed(next, country, extra)) next = addDays(next, direction);
  steps.push({ key: direction > 0 ? 'closedNext' : 'closedBefore', values: { date: day, reason, next } });
  return next;
}

/** Working days after `from`, up to and including `to`. */
function workingDaysBetween(from, to, country, extra) {
  let count = 0;
  for (let day = addDays(from, 1); day <= to; day = addDays(day, 1)) if (!isClosed(day, country, extra)) count++;
  return count;
}

/**
 * @param {object} input
 * @param {string} input.system   One of SYSTEMS.
 * @param {string} input.start    'YYYY-MM-DD': the day of the event the term runs from
 *                                (communication, judgment...), or for backward terms the hearing.
 * @param {number} input.amount
 * @param {string} input.unit     One of UNITS[system].
 * @param {'after' | 'before'} [input.direction]
 * @param {string} [input.country]  Holidays to skip (see HOLIDAY_COUNTRIES); '' for weekends only.
 * @param {string[]} [input.daysOff]  Extra closed days.
 * @param {boolean} [input.extend]  Generic system only: move a closed last day to the next working day.
 * @returns {{ last: string, steps: Array<{ key: string, values: object }> }}
 */
export function computeDeadline({ system, start, amount, unit, direction = 'after', country, daysOff = [], extend = true }) {
  const n = Math.max(0, Math.floor(amount));
  const where = country ?? DEFAULT_COUNTRY[system] ?? '';
  const extra = new Set(daysOff);
  const steps = [];

  if (direction === 'before' && BACKWARD.includes(system) && unit === 'days') {
    // "Cel puțin N zile libere înainte": neither the hearing day nor the act's day counts.
    const last = addDays(start, -(n + 1));
    steps.push({ key: 'backward', values: { n, date: start, from: addDays(start, -n), to: addDays(start, -1), last } });
    return { last: moveOff(last, where, extra, steps, -1), steps };
  }

  if (unit === 'workingDays') {
    let day = start;
    for (let left = n; left > 0; ) {
      day = addDays(day, 1);
      if (!isClosed(day, where, extra)) left--;
    }
    steps.push({ key: 'startExcluded', values: { date: start } });
    steps.push({ key: 'workingDays', values: { n, from: addDays(start, 1), to: day } });
    return { last: day, steps };
  }

  const custody = system === 'ro-custody';
  const freeDays = system === 'ro-civil' || system === 'ro-criminal';
  let last;
  if (unit === 'days') {
    if (custody) {
      last = addDays(start, n - 1);
      steps.push({ key: 'startIncluded', values: { date: start } });
      steps.push({ key: 'countDays', values: { n, from: start, to: last } });
    } else {
      last = addDays(start, n);
      steps.push({ key: 'startExcluded', values: { date: start } });
      steps.push({ key: 'countDays', values: { n, from: addDays(start, 1), to: last } });
      if (freeDays) {
        steps.push({ key: 'endExcluded', values: { date: last, next: addDays(last, 1) } });
        last = addDays(last, 1);
      }
    }
  } else {
    const months = unit === 'years' ? n * 12 : n;
    let clamped = false;
    if (unit === 'weeks') last = addDays(start, n * 7);
    else ({ day: last, clamped } = addMonths(start, months));
    steps.push({ key: 'corresponding', values: { n, unit, date: last } });
    if (clamped) steps.push({ key: 'noSuchDay', values: { date: last } });
    if (custody) {
      last = addDays(last, -1);
      steps.push({ key: 'custodyEnd', values: { date: last } });
    }
  }

  if (custody) {
    steps.push({ key: 'noExtension', values: {} });
    return { last, steps };
  }

  if (system === 'generic' && !extend) return { last, steps };
  last = moveOff(last, where, extra, steps);

  // Reg. 1182/71, art. 3(5): a period of two days or more holds at least two working days.
  if (system === 'eu' && !(unit === 'days' && n < 2)) {
    const before = last;
    while (workingDaysBetween(start, last, where, extra) < 2) last = addDays(last, 1);
    if (last !== before) steps.push({ key: 'twoWorkingDays', values: { next: last } });
  }
  return { last, steps };
}

/** The deadline as an all-day calendar event (.ics). */
export function toIcs({ title, description, day }) {
  const compact = (value) => value.replace(/-/g, '');
  const escape = (text) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//app.ionelul.com//Deadline calculator//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${compact(day)}-${Math.random().toString(36).slice(2)}@app.ionelul.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(day)}`,
    `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`,
    `SUMMARY:${escape(title)}`,
    `DESCRIPTION:${escape(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-P2D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
