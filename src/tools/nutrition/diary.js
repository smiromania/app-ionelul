/**
 * The food diary: a profile, the entries of each day and the products saved
 * from barcodes. It lives in this browser's localStorage only; export and
 * import move it as JSON, and CSV gives the entries to a spreadsheet.
 * The helpers are pure, so the MCP server can reuse the format.
 */
import { scale } from './calculator.js';

export const STORAGE_KEY = 'calorie-tracker.v1';
export const FORMAT = 'app.ionelul.com/calorie-tracker';

export const emptyDiary = () => ({ profile: null, days: {}, products: {} });

const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

/**
 * An entry: what was eaten, how much, and its nutrition at the time, so a
 * later change to the food list doesn't rewrite the past.
 * `source` is { food: id } for the built-in list, { barcode } for a saved
 * product, { recipe: id } for a recipe, or null for a custom entry.
 */
export function makeEntry({ id, meal, name, grams, per100, source = null }) {
  const values = scale(per100, grams);
  return {
    id,
    meal,
    name,
    grams: Math.round(grams * 10) / 10,
    source,
    ...Object.fromEntries(NUTRIENTS.map((key) => [key, Math.round(values[key] * 10) / 10])),
  };
}

export const addEntry = (diary, date, entry) => ({ ...diary, days: { ...diary.days, [date]: [...(diary.days[date] ?? []), entry] } });

export function removeEntry(diary, date, id) {
  const left = (diary.days[date] ?? []).filter((entry) => entry.id !== id);
  const days = { ...diary.days };
  if (left.length) days[date] = left;
  else delete days[date];
  return { ...diary, days };
}

export const saveProduct = (diary, product) => ({ ...diary, products: { ...diary.products, [product.code]: product } });

export function totals(entries) {
  const total = Object.fromEntries(NUTRIENTS.map((key) => [key, 0]));
  for (const entry of entries) for (const key of NUTRIENTS) total[key] += entry[key] ?? 0;
  return total;
}

/** YYYY-MM-DD in local time. */
export function dayKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftDay(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + days));
}

/** Daily totals for the `count` days ending on `end`, oldest first. */
export function history(diary, end, count = 7) {
  return Array.from({ length: count }, (_, i) => {
    const date = shiftDay(end, i - count + 1);
    return { date, ...totals(diary.days[date] ?? []) };
  });
}

export const exportJson = (diary) => JSON.stringify({ format: FORMAT, version: 1, ...diary }, null, 2);

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A diary from exported JSON; throws on anything else, so a bad file never replaces the data. */
export function importJson(text) {
  const data = JSON.parse(text);
  if (data?.format !== FORMAT || typeof data.days !== 'object' || data.days === null) throw new Error('not a calorie tracker export');
  const days = {};
  for (const [date, entries] of Object.entries(data.days)) {
    if (!DATE.test(date) || !Array.isArray(entries)) throw new Error(`bad day ${date}`);
    days[date] = entries.map((entry) => {
      if (
        typeof entry?.id !== 'string' ||
        typeof entry.name !== 'string' ||
        !isNumber(entry.grams) ||
        !NUTRIENTS.every((key) => isNumber(entry[key]))
      ) {
        throw new Error(`bad entry on ${date}`);
      }
      return {
        id: entry.id,
        meal: entry.meal,
        name: entry.name,
        grams: entry.grams,
        source: entry.source ?? null,
        ...Object.fromEntries(NUTRIENTS.map((key) => [key, entry[key]])),
      };
    });
  }
  const products = {};
  for (const [code, product] of Object.entries(data.products ?? {})) {
    if (typeof product?.name === 'string' && NUTRIENTS.slice(0, 4).every((key) => isNumber(product[key])))
      products[code] = { ...product, code };
  }
  return { profile: data.profile ?? null, days, products };
}

const csvCell = (value) => (/[",\n;]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value));

/** Every entry as a row: date, meal, food, grams and nutrients. */
export function toCsv(diary, mealNames = {}) {
  const rows = [['date', 'meal', 'food', 'grams', ...NUTRIENTS]];
  for (const date of Object.keys(diary.days).sort()) {
    for (const entry of diary.days[date]) {
      rows.push([date, mealNames[entry.meal] ?? entry.meal, entry.name, entry.grams, ...NUTRIENTS.map((key) => entry[key])]);
    }
  }
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}

export function loadDiary(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return raw ? importJson(raw) : emptyDiary();
  } catch {
    return emptyDiary();
  }
}

/** False when storage is blocked or full; the diary still works for this visit. */
export function storeDiary(diary, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, exportJson(diary));
    return true;
  } catch {
    return false;
  }
}
