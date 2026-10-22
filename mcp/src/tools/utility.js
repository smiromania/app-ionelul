import { z } from 'zod';
import { contrast, fixContrast, formats, harmonies, parse, scale, toHex } from '../../../src/tools/color.js';
import { POPULAR, loadRates } from '../../../src/tools/currency.js';
import { localZone, offsetLabel, offsetMinutes, formatWall, fromInputValue, supportedZones, timestampToMs } from '../../../src/tools/time.js';
import { CATEGORIES, convert, formatValue } from '../../../src/tools/units.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });

const UNIT_LIST = Object.entries(CATEGORIES)
  .map(([category, units]) => `${category}: ${units.map((unit) => unit.id).join(', ')}`)
  .join('; ');

export function register(server) {
  server.registerTool(
    'unit_convert',
    {
      title: 'Convert units',
      description: `Converts a value between units of one category, including temperature and fuel economy. Units by id: ${UNIT_LIST}.`,
      inputSchema: {
        value: z.number(),
        from: z.string().describe('Unit id, e.g. "mi"'),
        to: z.string().optional().describe('Unit id; leave out to get every unit of the category'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ value, from, to }) => {
      const category = Object.keys(CATEGORIES).find((key) => CATEGORIES[key].some((unit) => unit.id === from));
      if (!category) throw new Error(`Unknown unit "${from}"`);
      const targets = to ? CATEGORIES[category].filter((unit) => unit.id === to) : CATEGORIES[category].filter((unit) => unit.id !== from);
      if (!targets.length) throw new Error(`"${to}" is not a ${category} unit (${CATEGORIES[category].map((unit) => unit.id).join(', ')})`);
      const symbol = (id) => CATEGORIES[category].find((unit) => unit.id === id).symbol;
      return reply(targets.map((unit) => `${formatValue(value, 'en')} ${symbol(from)} = ${formatValue(convert(category, from, unit.id, value), 'en')} ${unit.symbol}`).join('\n'));
    },
  );

  server.registerTool(
    'currency_convert',
    {
      title: 'Convert currencies',
      description:
        'Converts an amount between currencies at the European Central Bank reference rates (published each working day, via the Frankfurter API). ' +
        'Only the rate list is fetched; the amount stays on this machine.',
      inputSchema: {
        amount: z.number(),
        from: z.string().describe('ISO code, e.g. "EUR"'),
        to: z.array(z.string()).optional().describe(`ISO codes; leave out for ${POPULAR.join(', ')}`),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ amount, from, to }) => {
      const { rates, date } = await loadRates();
      const codes = [from, ...(to ?? [])].map((code) => code.trim().toUpperCase());
      const unknown = codes.filter((code) => !rates[code]);
      if (unknown.length) throw new Error(`No ECB rate for ${unknown.join(', ')} (known: ${Object.keys(rates).sort().join(', ')})`);
      const [base, ...targets] = codes;
      const money = new Intl.NumberFormat('en', { maximumFractionDigits: 4 });
      const lines = (targets.length ? targets : POPULAR.filter((code) => code !== base && rates[code])).map(
        (code) => `${money.format(amount)} ${base} = ${money.format((amount * rates[code]) / rates[base])} ${code}`,
      );
      return reply([...lines, '', `ECB reference rates of ${date}`].join('\n'));
    },
  );

  server.registerTool(
    'timestamp_convert',
    {
      title: 'Unix timestamps and time zones',
      description:
        'Turns a Unix timestamp (seconds, ms, µs or ns, detected by length) or a wall-clock date and time in a zone into the instant in UTC, ' +
        'the time in other IANA zones (with daylight saving) and every timestamp unit. With nothing given it uses now.',
      inputSchema: {
        timestamp: z.string().optional().describe('e.g. "1760270400" or "1760270400123"'),
        unit: z.enum(['auto', 's', 'ms', 'us', 'ns']).optional(),
        date: z.string().optional().describe('Wall time "YYYY-MM-DDTHH:mm[:ss]" in `zone`, instead of a timestamp'),
        zone: z.string().optional().describe('IANA zone for `date` (default UTC)'),
        zones: z.array(z.string()).optional().describe('Zones to show the instant in (default UTC and this machine’s zone)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ timestamp, unit = 'auto', date, zone = 'UTC', zones }) => {
      const known = new Set(supportedZones());
      for (const z2 of [zone, ...(zones ?? [])]) if (!known.has(z2)) throw new Error(`Unknown time zone "${z2}"`);
      let ms = Date.now();
      let detected = null;
      if (timestamp !== undefined && date !== undefined) throw new Error('Pass timestamp or date, not both');
      if (timestamp !== undefined) {
        const parsed = timestampToMs(timestamp, unit);
        if (!parsed) throw new Error('That is not a timestamp');
        ({ ms } = parsed);
        detected = parsed.unit;
      } else if (date !== undefined) {
        ms = fromInputValue(date.trim().replace(' ', 'T'), zone);
        if (ms == null) throw new Error('Give the date as YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss');
      }
      const shown = [...new Set(zones ?? ['UTC', localZone()])];
      return reply(
        [
          ...(detected ? [`Read as ${{ s: 'seconds', ms: 'milliseconds', us: 'microseconds', ns: 'nanoseconds' }[detected]}`] : []),
          `ISO 8601: ${new Date(ms).toISOString()}`,
          ...shown.map((z2) => `${z2}: ${formatWall(ms, z2)} (${offsetLabel(offsetMinutes(ms, z2))})`),
          `Seconds: ${Math.floor(ms / 1000)}`,
          `Milliseconds: ${ms}`,
          `Microseconds: ${BigInt(ms) * 1000n}`,
          `Nanoseconds: ${BigInt(ms) * 1000000n}`,
        ].join('\n'),
      );
    },
  );

  server.registerTool(
    'color_convert',
    {
      title: 'Colour formats and contrast',
      description:
        'Converts a colour (hex, rgb(), hsl(), hwb(), hsv(), cmyk(), lab(), lch(), oklab(), oklch(); not CSS names) to every format. ' +
        'With `background`, gives the WCAG 2 contrast ratio, the AA/AAA verdicts and, when it fails, the nearest colour that passes. Can add a tint/shade scale and harmonies.',
      inputSchema: {
        color: z.string(),
        background: z.string().optional().describe('Check contrast against this colour'),
        target: z.number().min(1).max(21).optional().describe('Contrast ratio to fix towards (default 4.5, AA for normal text)'),
        scale: z.boolean().optional().describe('Nine tints and shades, light to dark'),
        harmonies: z.boolean().optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ color, background, target = 4.5, scale: withScale = false, harmonies: withHarmonies = false }) => {
      const fg = parse(color, false);
      if (!fg) throw new Error(`Could not read the colour "${color}"`);
      const lines = Object.entries(formats(fg)).map(([key, value]) => `${key}: ${value}`);
      if (background !== undefined) {
        const bg = parse(background, false);
        if (!bg) throw new Error(`Could not read the colour "${background}"`);
        const ratio = contrast(fg, { ...bg, a: 1 });
        const verdict = (min) => (ratio >= min ? 'pass' : 'fail');
        lines.push(
          '',
          `Contrast on ${toHex(bg)}: ${ratio.toFixed(2)}:1`,
          `AA normal text (4.5): ${verdict(4.5)}, AA large text (3): ${verdict(3)}, AAA normal (7): ${verdict(7)}, AAA large (4.5): ${verdict(4.5)}`,
        );
        if (ratio < target) {
          const fixed = fixContrast(fg, { ...bg, a: 1 }, target);
          lines.push(fixed ? `Nearest colour reaching ${target}:1: ${toHex(fixed)} (${contrast(fixed, bg).toFixed(2)}:1)` : `No colour of this hue reaches ${target}:1 on that background`);
        }
      }
      if (withScale) lines.push('', `Scale: ${scale(fg).map(toHex).join(' ')}`);
      if (withHarmonies) lines.push('', ...Object.entries(harmonies(fg)).map(([name, list]) => `${name}: ${list.map(toHex).join(' ')}`));
      return reply(lines.join('\n'));
    },
  );
}
