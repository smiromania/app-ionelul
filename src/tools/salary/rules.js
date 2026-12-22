/**
 * Romanian pay and small-business taxes, in lei. Sources: Codul fiscal art. 77
 * (deductions), 118, 148, 170, 174 (self-employed), OUG 89/2025 and OUG
 * 54/2026 (the tax-free part of the minimum wage), HG 146/2026 (minimum wage).
 * `wage`: minimum gross wage; `free`: its tax-free part, up to `freeCap` gross;
 * `yearWage`: the wage of 1 January, which sets the yearly thresholds.
 */
export const PERIODS = {
  '2026-1': { wage: 4050, free: 300, freeCap: 4300, yearWage: 4050 },
  '2026-2': { wage: 4325, free: 200, freeCap: 4600, yearWage: 4050 },
  '2027-1': { wage: 4325, free: 200, freeCap: 4600, yearWage: 4325 },
};
/** The period on `date`; the last known one after that. */
export function currentPeriod(date = new Date()) {
  const key = `${date.getFullYear()}-${date.getMonth() < 6 ? 1 : 2}`;
  return PERIODS[key] ? key : date.getFullYear() < 2026 ? '2026-1' : '2027-1';
}

export const CAS = 0.25;
export const CASS = 0.1;
export const TAX = 0.1;
export const CAM = 0.0225;
const BASE_PERCENT = [20, 25, 30, 35, 45];

const lei = (value) => Math.round(value + 1e-9);

/** The basic personal deduction plus the ones for under 26 and for children at school. */
export function deduction(gross, { wage }, { mainJob, dependants, under26, pupils }) {
  if (!mainJob) return 0;
  const over = Math.max(0, gross - wage);
  let total = pupils * 100;
  if (over <= 2000) {
    const percent = Math.max(0, BASE_PERCENT[Math.min(4, dependants)] - 0.5 * Math.ceil(over / 50));
    total += lei((percent * wage) / 100);
    if (under26) total += lei(0.15 * wage);
  }
  return total;
}

/** A month's pay from the gross salary (full time). */
export function fromGross(gross, period, options) {
  const rules = PERIODS[period];
  // The tax-free part is for a base salary equal to the minimum wage.
  const free = options.mainJob && gross === rules.wage ? rules.free : 0;
  const base = gross - free;
  const cas = lei(base * CAS);
  const cass = lei(base * CASS);
  const personal = Math.min(deduction(gross, rules, options), Math.max(0, base - cas - cass));
  const taxable = base - cas - cass - personal;
  const tax = lei(taxable * TAX);
  const cam = lei(base * CAM);
  return { gross, free, cas, cass, deduction: personal, taxable, tax, net: gross - cas - cass - tax, cam, cost: gross + cam };
}

/** The lowest gross, from the minimum wage up, that gives at least `value` as 'net' or as 'cost'. */
export function toGross(value, key, period, options) {
  let gross = Math.max(PERIODS[period].wage, Math.floor(value / (key === 'cost' ? 1.03 : 1)));
  while (fromGross(gross, period, options)[key] < value) gross++;
  return fromGross(gross, period, options);
}

/** A year as a sole trader (PFA, real system) on `income` minus `expenses`. */
export function selfEmployed(income, expenses, period, { pensioner = false, employed = false } = {}) {
  const { yearWage: wage } = PERIODS[period];
  const profit = Math.max(0, income - expenses);
  const casBase = pensioner || profit < 12 * wage ? 0 : profit < 24 * wage ? 12 * wage : 24 * wage;
  const floor = pensioner || employed ? 0 : 6 * wage;
  const cassBase = profit ? Math.min(72 * wage, Math.max(floor, profit)) : 0;
  const cas = lei(casBase * CAS);
  const cass = lei(cassBase * CASS);
  const tax = lei(Math.max(0, profit - cas - cass) * TAX);
  return { profit, cas, cass, tax, taxes: cas + cass + tax, net: profit - cas - cass - tax };
}

/** A year with a one-owner company (SRL) that pays all its profit as dividends. */
export function company(income, expenses, period, { micro = true } = {}) {
  const { yearWage: wage } = PERIODS[period];
  const profit = income - expenses;
  const companyTax = lei(micro ? income * 0.01 : Math.max(0, profit) * 0.16);
  const dividends = Math.max(0, profit - companyTax);
  const dividendTax = lei(dividends * 0.16);
  const received = dividends - dividendTax;
  const cassWages = [24, 12, 6].find((n) => received >= n * wage) ?? 0;
  const cass = lei(cassWages * wage * CASS);
  return { profit, companyTax, dividendTax, cass, taxes: companyTax + dividendTax + cass, net: received - cass };
}
