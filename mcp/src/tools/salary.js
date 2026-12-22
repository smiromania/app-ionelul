import { z } from 'zod';
import { PERIODS, company, currentPeriod, fromGross, selfEmployed, toGross } from '../../../src/tools/salary/rules.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const lei = (n) => `${new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(n)} lei`;
const NOTE = 'For information only: full-time work, no sector exemptions. Check important decisions with an accountant.';
const PERIOD_NAMES = Object.keys(PERIODS);
const period = z.enum(PERIOD_NAMES).optional().describe('Half-year whose rules apply, e.g. "2026-2" for July to December 2026; default: today');

const family = {
  main_job: z.boolean().optional().describe('The job with the personal deduction (default true)'),
  dependants: z.number().int().min(0).max(20).optional().describe('People in care, for the personal deduction (4 and more count the same)'),
  under_26: z.boolean().optional().describe('Extra deduction for employees under 26'),
  pupils: z.number().int().min(0).max(20).optional().describe('Children under 18 at school: 100 lei each'),
};
const optionsOf = ({ main_job: mainJob = true, dependants = 0, under_26: under26 = false, pupils = 0 }) => ({ mainJob, dependants, under26, pupils });

export function register(server) {
  server.registerTool(
    'romanian_salary',
    {
      title: 'Romanian salary calculator',
      description:
        'Romanian monthly pay from the gross salary, the net salary or the employer’s total cost: pension (CAS), health (CASS), personal deduction, income tax, ' +
        `work insurance (CAM), net and cost, per month and per year. Knows the tax-free part of the minimum wage. Rules for: ${PERIOD_NAMES.join(', ')}. Amounts in lei.`,
      inputSchema: {
        amount: z.number().positive().max(10_000_000).describe('Lei per month'),
        from: z.enum(['gross', 'net', 'cost']).optional().describe('What `amount` is (default gross)'),
        period,
        ...family,
      },
      annotations: { readOnlyHint: true },
    },
    async ({ amount, from = 'gross', period: chosen, ...rest }) => {
      const key = chosen ?? currentPeriod();
      const options = optionsOf(rest);
      const typed = Math.round(amount);
      const pay = from === 'gross' ? fromGross(typed, key, options) : toGross(typed, from, key, options);
      const { wage } = PERIODS[key];
      const rows = [
        ['Gross', pay.gross],
        ['Pension, CAS 25%', -pay.cas],
        ['Health, CASS 10%', -pay.cass],
        ['Personal deduction', pay.deduction],
        ...(pay.free ? [['Tax-free part of the minimum wage', pay.free]] : []),
        ['Income tax 10%', -pay.tax],
        ['Net', pay.net],
        ['Work insurance, CAM 2.25%', pay.cam],
        ['Employer’s cost', pay.cost],
      ];
      const lines = [`Rules for ${key}, minimum gross wage ${lei(wage)}`, ...rows.map(([label, n]) => `${label}: ${lei(n)} a month, ${lei(n * 12)} a year`)];
      if (from === 'gross' ? typed < wage : pay.gross === wage && pay[from] > typed) lines.push(`${lei(typed)} ${from} is below the minimum wage for full-time work.`);
      return reply([...lines, NOTE].join('\n'));
    },
  );

  server.registerTool(
    'romanian_business_tax',
    {
      title: 'Compare PFA, SRL and employment',
      description:
        'What is left in a year from the same Romanian income as a sole trader (PFA, real system), a one-owner micro-company (SRL, 1% of income), an SRL on profit tax (16%), ' +
        `all profit paid as dividends, and as an employee whose yearly cost is the same money. Rules for: ${PERIOD_NAMES.join(', ')}. Amounts in lei.`,
      inputSchema: {
        income: z.number().min(0).max(1_000_000_000).describe('Lei a year, without VAT'),
        expenses: z.number().min(0).max(1_000_000_000).optional().describe('Deductible expenses in lei a year (default 0)'),
        pensioner: z.boolean().optional().describe('PFA: a pensioner owes no pension contribution'),
        employed: z.boolean().optional().describe('PFA: also has a job, so the minimum health contribution does not apply'),
        period,
        ...family,
      },
      annotations: { readOnlyHint: true },
    },
    async ({ income, expenses = 0, pensioner = false, employed = false, period: chosen, ...rest }) => {
      const key = chosen ?? currentPeriod();
      const [earned, spent] = [Math.round(income), Math.round(expenses)];
      const options = optionsOf(rest);
      const monthly = (earned - spent) / 12;
      const plans = [
        ['Sole trader (PFA)', selfEmployed(earned, spent, key, { pensioner, employed })],
        ['Company (SRL), 1% micro-company', company(earned, spent, key)],
        ['Company (SRL), 16% profit tax', company(earned, spent, key, { micro: false })],
      ];
      if (monthly >= fromGross(PERIODS[key].wage, key, options).cost) {
        let pay = toGross(Math.floor(monthly), 'cost', key, options);
        if (pay.cost > monthly) pay = fromGross(pay.gross - 1, key, options);
        plans.push([`Employee, ${lei(pay.gross)} gross a month`, { net: pay.net * 12, taxes: (pay.cost - pay.net) * 12 }]);
      }
      const names = { companyTax: 'company tax', dividendTax: 'dividend tax', cas: 'CAS', cass: 'CASS', tax: 'income tax' };
      const lines = plans
        .sort(([, a], [, b]) => b.net - a.net)
        .map(([label, plan]) => {
          const parts = Object.entries(names).filter(([part]) => part in plan).map(([part, name]) => `${name} ${lei(plan[part])}`);
          return `${label}: ${lei(plan.net)} left, ${lei(plan.taxes)} taxes${parts.length ? ` (${parts.join(', ')})` : ''}`;
        });
      return reply([`Rules for ${key}; ${lei(earned)} income, ${lei(spent)} expenses a year, best first:`, ...lines, 'Accounting fees are not included.', NOTE].join('\n'));
    },
  );
}
