/**
 * Unit categories for the converter. A unit is a factor to the category's base
 * unit, or a pair of functions (temperature, fuel economy). `intl` is the name
 * Intl.NumberFormat knows the unit by, so its name can be shown in the visitor's
 * language; units without one use `name`.
 */
const u = (id, symbol, factor, intl, name) => ({ id, symbol, factor, intl, name });

export const CATEGORIES = {
  length: [
    u('m', 'm', 1, 'meter', 'meter'),
    u('km', 'km', 1000, 'kilometer', 'kilometer'),
    u('cm', 'cm', 0.01, 'centimeter', 'centimeter'),
    u('mm', 'mm', 0.001, 'millimeter', 'millimeter'),
    u('um', 'µm', 1e-6, undefined, 'micrometer'),
    u('mi', 'mi', 1609.344, 'mile', 'mile'),
    u('yd', 'yd', 0.9144, 'yard', 'yard'),
    u('ft', 'ft', 0.3048, 'foot', 'foot'),
    u('in', 'in', 0.0254, 'inch', 'inch'),
    u('nmi', 'nmi', 1852, undefined, 'nautical mile'),
  ],
  mass: [
    u('kg', 'kg', 1, 'kilogram', 'kilogram'),
    u('g', 'g', 0.001, 'gram', 'gram'),
    u('mg', 'mg', 1e-6, undefined, 'milligram'),
    u('t', 't', 1000, undefined, 'tonne'),
    u('lb', 'lb', 0.45359237, 'pound', 'pound'),
    u('oz', 'oz', 0.028349523125, 'ounce', 'ounce'),
    u('st', 'st', 6.35029318, 'stone', 'stone'),
    u('ct', 'ct', 0.0002, undefined, 'carat'),
  ],
  volume: [
    u('l', 'L', 1, 'liter', 'liter'),
    u('ml', 'mL', 0.001, 'milliliter', 'milliliter'),
    u('m3', 'm³', 1000, undefined, 'cubic meter'),
    u('cm3', 'cm³', 0.001, undefined, 'cubic centimeter'),
    u('galus', 'gal (US)', 3.785411784, 'gallon', 'US gallon'),
    u('galuk', 'gal (UK)', 4.54609, undefined, 'imperial gallon'),
    u('qt', 'qt', 0.946352946, undefined, 'US quart'),
    u('pt', 'pt', 0.473176473, undefined, 'US pint'),
    u('cup', 'cup', 0.2365882365, undefined, 'US cup'),
    u('floz', 'fl oz', 0.0295735295625, 'fluid-ounce', 'US fluid ounce'),
    u('tbsp', 'tbsp', 0.01478676478125, undefined, 'tablespoon'),
    u('tsp', 'tsp', 0.00492892159375, undefined, 'teaspoon'),
  ],
  area: [
    u('m2', 'm²', 1, undefined, 'square meter'),
    u('km2', 'km²', 1e6, undefined, 'square kilometer'),
    u('ha', 'ha', 10000, 'hectare', 'hectare'),
    u('cm2', 'cm²', 1e-4, undefined, 'square centimeter'),
    u('mi2', 'mi²', 2589988.110336, undefined, 'square mile'),
    u('ac', 'ac', 4046.8564224, 'acre', 'acre'),
    u('yd2', 'yd²', 0.83612736, undefined, 'square yard'),
    u('ft2', 'ft²', 0.09290304, undefined, 'square foot'),
    u('in2', 'in²', 0.00064516, undefined, 'square inch'),
  ],
  temperature: [
    { id: 'c', symbol: '°C', intl: 'celsius', name: 'degree Celsius', to: (x) => x + 273.15, from: (k) => k - 273.15 },
    { id: 'f', symbol: '°F', intl: 'fahrenheit', name: 'degree Fahrenheit', to: (x) => ((x - 32) * 5) / 9 + 273.15, from: (k) => ((k - 273.15) * 9) / 5 + 32 },
    { id: 'k', symbol: 'K', name: 'kelvin', to: (x) => x, from: (k) => k },
  ],
  speed: [
    u('ms', 'm/s', 1, 'meter-per-second', 'meter per second'),
    u('kmh', 'km/h', 1 / 3.6, 'kilometer-per-hour', 'kilometer per hour'),
    u('mph', 'mph', 0.44704, 'mile-per-hour', 'mile per hour'),
    u('kn', 'kn', 1852 / 3600, undefined, 'knot'),
    u('fts', 'ft/s', 0.3048, undefined, 'foot per second'),
    u('mach', 'Mach', 340.29, undefined, 'Mach'),
  ],
  time: [
    u('ms', 'ms', 0.001, 'millisecond', 'millisecond'),
    u('s', 's', 1, 'second', 'second'),
    u('min', 'min', 60, 'minute', 'minute'),
    u('h', 'h', 3600, 'hour', 'hour'),
    u('d', 'd', 86400, 'day', 'day'),
    u('wk', 'wk', 604800, 'week', 'week'),
    u('mo', 'mo', 2629800, 'month', 'month (30.44 days)'),
    u('yr', 'yr', 31557600, 'year', 'year (365.25 days)'),
  ],
  data: [
    u('bit', 'bit', 0.125, 'bit', 'bit'),
    u('B', 'B', 1, 'byte', 'byte'),
    u('KB', 'KB', 1e3, 'kilobyte', 'kilobyte'),
    u('MB', 'MB', 1e6, 'megabyte', 'megabyte'),
    u('GB', 'GB', 1e9, 'gigabyte', 'gigabyte'),
    u('TB', 'TB', 1e12, 'terabyte', 'terabyte'),
    u('PB', 'PB', 1e15, 'petabyte', 'petabyte'),
    u('KiB', 'KiB', 1024, undefined, 'kibibyte'),
    u('MiB', 'MiB', 1024 ** 2, undefined, 'mebibyte'),
    u('GiB', 'GiB', 1024 ** 3, undefined, 'gibibyte'),
    u('TiB', 'TiB', 1024 ** 4, undefined, 'tebibyte'),
  ],
  energy: [
    u('j', 'J', 1, undefined, 'joule'),
    u('kj', 'kJ', 1000, undefined, 'kilojoule'),
    u('cal', 'cal', 4.184, undefined, 'calorie'),
    u('kcal', 'kcal', 4184, undefined, 'kilocalorie'),
    u('wh', 'Wh', 3600, undefined, 'watt-hour'),
    u('kwh', 'kWh', 3.6e6, undefined, 'kilowatt-hour'),
    u('btu', 'BTU', 1055.05585262, undefined, 'British thermal unit'),
    u('ev', 'eV', 1.602176634e-19, undefined, 'electronvolt'),
  ],
  power: [
    u('w', 'W', 1, undefined, 'watt'),
    u('kw', 'kW', 1000, undefined, 'kilowatt'),
    u('mw', 'MW', 1e6, undefined, 'megawatt'),
    u('hp', 'hp', 745.69987158227, undefined, 'horsepower (mechanical)'),
    u('ps', 'PS', 735.49875, undefined, 'metric horsepower'),
    u('btuh', 'BTU/h', 0.29307107, undefined, 'BTU per hour'),
  ],
  pressure: [
    u('pa', 'Pa', 1, undefined, 'pascal'),
    u('kpa', 'kPa', 1000, undefined, 'kilopascal'),
    u('mpa', 'MPa', 1e6, undefined, 'megapascal'),
    u('bar', 'bar', 1e5, undefined, 'bar'),
    u('mbar', 'mbar', 100, undefined, 'millibar'),
    u('atm', 'atm', 101325, undefined, 'standard atmosphere'),
    u('psi', 'psi', 6894.757293168, undefined, 'pound per square inch'),
    u('mmhg', 'mmHg', 133.322387415, undefined, 'millimetre of mercury'),
  ],
  angle: [
    u('deg', '°', 1, 'degree', 'degree'),
    u('rad', 'rad', 180 / Math.PI, undefined, 'radian'),
    u('grad', 'grad', 0.9, undefined, 'gradian'),
    u('turn', 'turn', 360, undefined, 'full turn'),
  ],
  fuel: [
    { id: 'kml', symbol: 'km/L', name: 'kilometer per liter', to: (x) => x, from: (b) => b },
    { id: 'l100', symbol: 'L/100 km', name: 'liter per 100 kilometers', to: (x) => 100 / x, from: (b) => 100 / b },
    u('mpgus', 'mpg (US)', 0.425143707, undefined, 'miles per US gallon'),
    u('mpguk', 'mpg (UK)', 0.354006189, undefined, 'miles per imperial gallon'),
  ],
};

export const CATEGORY_IDS = [...Object.keys(CATEGORIES), 'currency'];

const toBase = (unit, x) => (unit.to ? unit.to(x) : x * unit.factor);
const fromBase = (unit, b) => (unit.from ? unit.from(b) : b / unit.factor);

/** Converts `value` between two units of one category. */
export function convert(category, fromId, toId, value) {
  const units = CATEGORIES[category];
  const from = units.find((unit) => unit.id === fromId);
  const to = units.find((unit) => unit.id === toId);
  return fromBase(to, toBase(from, value));
}

/** Converts between currencies given rates per 1 unit of one base currency. */
export const convertCurrency = (rates, from, to, value) => (value * rates[to]) / rates[from];

/** The unit's name in `locale`, or its English name when Intl has none. */
export function unitName(unit, locale) {
  if (unit.intl) {
    try {
      const part = new Intl.NumberFormat(locale, { style: 'unit', unit: unit.intl, unitDisplay: 'long' }).formatToParts(1).find((p) => p.type === 'unit');
      if (part) return part.value;
    } catch {
      // Not every browser knows every unit.
    }
  }
  return unit.name;
}

/** Number text with sensible rounding: grouped, up to 10 significant digits, exponent for extreme sizes. */
export function formatValue(value, locale) {
  if (!Number.isFinite(value)) return '–';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e15 || abs < 1e-6) return value.toExponential(6).replace(/\.?0+e/, 'e');
  return new Intl.NumberFormat(locale, { maximumSignificantDigits: 10, useGrouping: true }).format(value);
}

/** Reads a typed number; accepts a decimal comma. */
export function parseInput(text) {
  const clean = text.trim().replace(/\s/g, '');
  if (!clean) return null;
  const comma = clean.lastIndexOf(',');
  const dot = clean.lastIndexOf('.');
  let normalized = clean.replace(',', '.');
  if (comma !== -1 && dot !== -1) {
    // With both marks, the one that comes last is the decimal mark.
    const [decimal, group] = comma > dot ? [',', '.'] : ['.', ','];
    normalized = clean.split(group).join('').replace(decimal, '.');
  } else if (clean.indexOf(',') !== comma || clean.indexOf('.') !== dot) {
    // One mark repeated ("1.000.000", "1,000,000") can only be grouping.
    normalized = clean.replace(/[.,]/g, '');
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}
