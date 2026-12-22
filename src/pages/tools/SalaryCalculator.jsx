import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TbClipboardCopy, TbTable } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { loadRates } from '../../tools/currency';
import { copyText, saveText } from '../../tools/files';
import { PERIODS, company, currentPeriod, fromGross, selfEmployed, toGross } from '../../tools/salary/rules';

const TOOL = tools.find((tool) => tool.id === 'salary-calculator');
const RAISES = [-500, 250, 500, 1000, 2000, 3000];
const PARTS = [
  ['net', '#72c506'],
  ['cas', '#5ccfff'],
  ['cass', '#c792ea'],
  ['tax', '#ffb454'],
  ['cam', '#ff7b72'],
];
const subscribe = () => () => {};
const amount = (value) => Math.min(10_000_000, Math.max(0, Math.round(Number(value) || 0)));

export default function SalaryCalculator() {
  const { locale, t } = useI18n();
  const s = t.salary;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [tab, setTab] = useState('salary');
  // The page is prerendered: the period of today is only known in the browser.
  const today = useSyncExternalStore(subscribe, () => currentPeriod(), () => '2026-2');
  const [chosenPeriod, setPeriod] = useState(null);
  const period = chosenPeriod ?? today;
  const [mode, setMode] = useState('gross');
  const [value, setValue] = useState('6000');
  const [rate, setRate] = useState('');
  const [options, setOptions] = useState({ mainJob: true, dependants: 0, under26: false, pupils: 0 });
  const [business, setBusiness] = useState({ income: '150000', expenses: '20000', pensioner: false, employed: false });
  const [notice, setNotice] = useState(null);
  const set = (key) => (next) => setOptions((current) => ({ ...current, [key]: next }));

  useEffect(() => {
    // Offline, the rate field stays empty for the reader to fill in.
    loadRates().then(
      ({ rates }) => rates.RON && setRate((current) => current || rates.RON.toFixed(4)),
      () => {},
    );
  }, []);

  const lei = useMemo(() => new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 0 }), [locale]);
  const money = (n) => `${lei.format(n)} lei`;
  const euro = Number(String(rate).replace(',', '.'));
  const inEuro = (n) => (euro > 0 ? `${lei.format(n / euro)} €` : null);

  const typed = amount(value);
  const pay = mode === 'gross' ? fromGross(typed, period, options) : toGross(typed, mode, period, options);
  const { wage } = PERIODS[period];
  const rows = [
    ['gross', pay.gross],
    ['cas', -pay.cas],
    ['cass', -pay.cass],
    ['deduction', pay.deduction, true],
    ...(pay.free ? [['free', pay.free, true]] : []),
    ['tax', -pay.tax],
    ['net', pay.net],
    ['cam', pay.cam],
    ['cost', pay.cost],
  ];

  const income = amount(business.income);
  const expenses = amount(business.expenses);
  const budget = Math.max(0, income - expenses);
  // A salary whose yearly cost is what would be left as profit.
  let employee = null;
  if (budget / 12 >= fromGross(wage, period, options).cost) {
    employee = toGross(Math.floor(budget / 12), 'cost', period, options);
    if (employee.cost > budget / 12) employee = fromGross(employee.gross - 1, period, options);
  }
  const plans = [
    { id: 'pfa', ...selfEmployed(income, expenses, period, business) },
    { id: 'micro', ...company(income, expenses, period) },
    { id: 'profit', ...company(income, expenses, period, { micro: false }) },
    ...(employee ? [{ id: 'employee', net: employee.net * 12, taxes: (employee.cost - employee.net) * 12 }] : []),
  ];
  const best = Math.max(...plans.map((plan) => plan.net));

  const table = () => rows.map(([key, n]) => [s.rows[key], n, n * 12]);
  async function copy() {
    const ok = await copyText(table().map(([label, month]) => `${label}: ${money(month)}`).join('\n'));
    setNotice(ok ? t.textCommon.copied : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="segmented scan-modes" role="tablist">
        {['salary', 'business'].map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {s.tabs[id]}
          </button>
        ))}
      </div>

      <div className="bgr-workspace">
        <div className="pdf-main">
          {tab === 'salary' ? (
            <>
              <div className="sal-total" role="status">
                <span>{s.rows[mode === 'net' ? 'gross' : 'net']}</span>
                <strong data-testid="salary-result">{money(mode === 'net' ? pay.gross : pay.net)}</strong>
                {inEuro(mode === 'net' ? pay.gross : pay.net) && <span>{inEuro(mode === 'net' ? pay.gross : pay.net)}</span>}
              </div>
              {(mode === 'gross' ? typed < wage : pay[mode] > typed && pay.gross === wage) && <p className="field-hint">{s.belowMinimum.replace('{wage}', money(wage))}</p>}
              <div className="sal-bar" aria-hidden="true">
                {PARTS.map(([key, color]) => (
                  <span key={key} style={{ width: `${(pay[key] / (pay.cost || 1)) * 100}%`, background: color }} />
                ))}
              </div>
              <ul className="sal-legend">
                {PARTS.map(([key, color]) => (
                  <li key={key}>
                    <i style={{ background: color }} /> {s.rows[key]} {lei.format((pay[key] / (pay.cost || 1)) * 100)}%
                  </li>
                ))}
              </ul>
              <div className="sal-scroll">
                <table className="sal-table">
                  <thead>
                    <tr>
                      <th scope="col">{s.item}</th>
                      <th scope="col">{s.month}</th>
                      <th scope="col">{s.year}</th>
                      {euro > 0 && <th scope="col">€ / {s.month}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([key, n, minor]) => (
                      <tr key={key} className={['gross', 'net', 'cost'].includes(key) ? 'sal-strong' : minor ? 'sal-minor' : ''}>
                        <th scope="row">{s.rows[key]}</th>
                        <td>{money(n)}</td>
                        <td>{money(n * 12)}</td>
                        {euro > 0 && <td>{inEuro(n)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={copy}>
                  <TbClipboardCopy aria-hidden="true" /> {notice ?? t.textCommon.copy}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  onClick={() => saveText(`\uFEFF${[[s.item, s.month, s.year], ...table()].map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\r\n')}\r\n`, 'salary.csv', 'text/csv')}
                >
                  <TbTable aria-hidden="true" /> CSV
                </button>
              </div>

              <h2 className="panel-group__title sal-raise">{s.raise}</h2>
              <div className="sal-scroll">
                <table className="sal-table">
                  <thead>
                    <tr>
                      <th scope="col">{s.rows.gross}</th>
                      <th scope="col">{s.rows.net}</th>
                      <th scope="col">{s.difference}</th>
                      <th scope="col">{s.rows.cost}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {RAISES.filter((step) => pay.gross + step >= wage).map((step) => {
                      const next = fromGross(pay.gross + step, period, options);
                      return (
                        <tr key={step}>
                          <th scope="row">{money(next.gross)}</th>
                          <td>{money(next.net)}</td>
                          <td>
                            {next.net > pay.net ? '+' : ''}
                            {money(next.net - pay.net)}
                          </td>
                          <td>{money(next.cost)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <div className="sal-plans">
                {plans.map((plan) => (
                  <article key={plan.id} className={`panel-group${plan.net === best && best > 0 ? ' sal-best' : ''}`} data-testid={`plan-${plan.id}`}>
                    <h2 className="panel-group__title">{s.plans[plan.id]}</h2>
                    <p className="sal-plan-net">
                      {money(plan.net)} <small>/ {s.year}</small>
                    </p>
                    <p className="field-hint">
                      {money(plan.net / 12)} / {s.month}
                      {inEuro(plan.net / 12) && ` · ${inEuro(plan.net / 12)}`}
                    </p>
                    <dl>
                      {['cas', 'cass', 'tax', 'companyTax', 'dividendTax', 'taxes'].map((key) =>
                        plan[key] == null ? null : (
                          <div key={key}>
                            <dt>{s.rows[key]}</dt>
                            <dd>{money(plan[key])}</dd>
                          </div>
                        ),
                      )}
                    </dl>
                    <p className="field-hint">{s.planHints[plan.id]}</p>
                  </article>
                ))}
              </div>
              <p className="field-hint">{s.businessHint}</p>
            </>
          )}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.data}</legend>
            {tab === 'salary' ? (
              <>
                <div className="field">
                  <label htmlFor="sal-mode">{s.know}</label>
                  <select id="sal-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                    {['gross', 'net', 'cost'].map((key) => (
                      <option key={key} value={key}>
                        {s.rows[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sal-value">{s.amount}</label>
                  <input id="sal-value" type="number" inputMode="numeric" min={0} step={100} value={value} onChange={(e) => setValue(e.target.value)} />
                </div>
                <button type="button" className="text-btn" onClick={() => (setMode('gross'), setValue(String(wage)))}>
                  {s.useMinimum.replace('{wage}', money(wage))}
                </button>
              </>
            ) : (
              ['income', 'expenses'].map((key) => (
                <div key={key} className="field">
                  <label htmlFor={`sal-${key}`}>{s[key]}</label>
                  <input id={`sal-${key}`} type="number" inputMode="numeric" min={0} step={1000} value={business[key]} onChange={(e) => setBusiness({ ...business, [key]: e.target.value })} />
                </div>
              ))
            )}
            <div className="field">
              <label htmlFor="sal-period">{s.period}</label>
              <select id="sal-period" value={period} onChange={(e) => setPeriod(e.target.value)}>
                {Object.keys(PERIODS).map((key) => (
                  <option key={key} value={key}>
                    {s.half[key.slice(5)].replace('{year}', key.slice(0, 4))}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sal-rate">{s.rate}</label>
              <input id="sal-rate" type="text" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
          </fieldset>
          <fieldset className="panel-group">
            <legend>{s.situation}</legend>
            {tab === 'salary' ? (
              <>
                <label className="check-field">
                  <input type="checkbox" checked={options.mainJob} onChange={(e) => set('mainJob')(e.target.checked)} />
                  {s.mainJob}
                </label>
                <label className="check-field">
                  <input type="checkbox" checked={options.under26} disabled={!options.mainJob} onChange={(e) => set('under26')(e.target.checked)} />
                  {s.under26}
                </label>
                <div className="field">
                  <label htmlFor="sal-dependants">{s.dependants}</label>
                  <select id="sal-dependants" value={options.dependants} disabled={!options.mainJob} onChange={(e) => set('dependants')(Number(e.target.value))}>
                    {[0, 1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n === 4 ? '4+' : n}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="sal-pupils">{s.pupils}</label>
                  <input id="sal-pupils" type="number" min={0} max={20} value={options.pupils} disabled={!options.mainJob} onChange={(e) => set('pupils')(Math.min(20, amount(e.target.value)))} />
                </div>
              </>
            ) : (
              ['pensioner', 'employed'].map((key) => (
                <label key={key} className="check-field">
                  <input type="checkbox" checked={business[key]} onChange={(e) => setBusiness({ ...business, [key]: e.target.checked })} />
                  {s[key]}
                </label>
              ))
            )}
          </fieldset>
          <p className="field-hint">{s.disclaimer}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
