import { z } from 'zod';
import labels from 'deadline-labels';
import { DEFAULT_COUNTRY, SYSTEMS, UNITS, computeDeadline } from '../../../src/tools/legal/deadlines.js';
import { HOLIDAY_COUNTRIES } from '../../../src/tools/legal/holidays.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ALL_UNITS = [...new Set(Object.values(UNITS).flat())];

export function register(server) {
  server.registerTool(
    'legal_deadline',
    {
      title: 'Legal deadline',
      description:
        'The last day of a procedural or legal time limit, with each counting step explained. Systems: ' +
        'ro-civil (Romanian Civil Procedure Code art. 181-183, clear days: neither first nor last day counts), ro-criminal (CPP art. 269, same), ' +
        'ro-custody (CPP art. 271, preventive measures: both ends count, no holiday extension), ro-civil-code (Civil Code art. 2551-2553, limitation periods), ' +
        'eu (Regulation 1182/71), generic (calendar or working days). A last day on a weekend or public holiday moves to the next working day. ' +
        `Public holidays are computed for any year for: ${HOLIDAY_COUNTRIES.join(', ')} (GB = England and Wales, US = federal).`,
      inputSchema: {
        system: z.enum(SYSTEMS),
        start: z.string().regex(DATE).describe('YYYY-MM-DD: the day the term runs from (service, judgment, event); for direction "before", the hearing date'),
        amount: z.number().int().min(1).max(10000),
        unit: z.enum(ALL_UNITS).describe('workingDays only for eu and generic; ro-custody counts days or months'),
        direction: z.enum(['after', 'before']).optional().describe('"before": at least N clear days before `start` (ro-civil and ro-criminal, days only)'),
        country: z.string().optional().describe(`Holidays to skip: ${HOLIDAY_COUNTRIES.join(', ')}, or "" for weekends only; default RO for Romanian systems, none otherwise`),
        days_off: z.array(z.string().regex(DATE)).optional().describe('Extra closed days (regional holidays, court closures)'),
        extend: z.boolean().optional().describe('generic only: move a closed last day to the next working day (default true)'),
        language: z.enum(Object.keys(labels)).optional().describe('Language of the explanation; default en'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ system, start, amount, unit, direction = 'after', country, days_off = [], extend = true, language = 'en' }) => {
      if (!UNITS[system].includes(unit)) throw new Error(`${system} counts in ${UNITS[system].join(', ')}`);
      if (country && !HOLIDAY_COUNTRIES.includes(country)) throw new Error(`Unknown country ${country}: use one of ${HOLIDAY_COUNTRIES.join(', ')}`);
      const { last, steps } = computeDeadline({ system, start, amount, unit, direction, country: country ?? DEFAULT_COUNTRY[system] ?? '', daysOff: days_off, extend });
      const text = labels[language];
      const date = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      const long = new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      const at = (day) => new Date(`${day}T00:00:00Z`);
      const lines = steps.map(({ key, values }) => {
        const v = { ...values };
        for (const name of ['date', 'from', 'to', 'next', 'last']) if (v[name]) v[name] = date.format(at(v[name]));
        if (v.reason) v.reason = text.reasons[v.reason];
        if (v.unit) v.unit = text.unitNouns[v.unit];
        return `- ${text.steps[key].replace(/\{(\w+)\}/g, (_, name) => v[name] ?? '')}`;
      });
      return { content: [{ type: 'text', text: [`${last} (${long.format(at(last))})`, ...lines, `- ${text.notes[system]}`].join('\n') }] };
    },
  );
}
