import { useMemo, useState, useSyncExternalStore } from 'react';
import { TbCalendarPlus, TbClipboardCopy, TbPlus, TbX } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveText } from '../../tools/files';
import { BACKWARD, DEFAULT_COUNTRY, PRESETS, SYSTEMS, UNITS, computeDeadline, toIcs } from '../../tools/legal/deadlines';
import { HOLIDAY_COUNTRIES, holidaysOf, isClosed, iso, weekday } from '../../tools/legal/holidays';

const TOOL = tools.find((tool) => tool.id === 'deadline-calculator');
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
/** Holidays that fit the interface language, for the systems that don't fix them. */
const LOCALE_COUNTRY = { ro: 'RO', en: 'GB', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', pt: 'PT', nl: 'NL', pl: 'PL', cs: 'CZ', hu: 'HU', bg: 'BG', uk: '', tr: '' };

/** Today as 'YYYY-MM-DD' in local time; '' on the server, so the prerendered page shows no date. */
const subscribeNever = () => () => {};
const localToday = () => {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
};

/** The weeks of the month holding `day`, Monday first. */
function monthGrid(day) {
  const [year, month] = day.split('-').map(Number);
  const first = iso(year, month, 1);
  const lead = (weekday(first) + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => iso(year, month, i + 1))];
  while (cells.length % 7) cells.push(null);
  return cells;
}

export default function DeadlineCalculator() {
  const { locale, t } = useI18n();
  const s = t.deadlines;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const today = useSyncExternalStore(subscribeNever, localToday, () => '');
  const [system, setSystem] = useState(locale === 'ro' ? 'ro-civil' : 'eu');
  const [preset, setPreset] = useState('');
  const [startChoice, setStart] = useState(null);
  const [amount, setAmount] = useState('30');
  const [unit, setUnit] = useState('days');
  const [direction, setDirection] = useState('after');
  const [countryChoice, setCountry] = useState(null);
  const [daysOff, setDaysOff] = useState([]);
  const [dayOff, setDayOff] = useState('');
  const [extend, setExtend] = useState(true);
  const [notice, setNotice] = useState(null);

  const start = startChoice ?? today;
  const country = countryChoice ?? DEFAULT_COUNTRY[system] ?? LOCALE_COUNTRY[locale] ?? '';
  const backwardAllowed = BACKWARD.includes(system) && unit === 'days';
  const dir = backwardAllowed ? direction : 'after';

  const regions = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    return HOLIDAY_COUNTRIES.map((code) => ({ code, name: code === 'GB' ? `${names.of('GB')} (England & Wales)` : names.of(code) })).sort((a, b) =>
      a.name.localeCompare(b.name, locale),
    );
  }, [locale]);
  const longDate = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), [locale]);
  const shortDate = useMemo(() => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), [locale]);
  const monthTitle = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }), [locale]);
  const weekdayNames = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    // 2024-01-01 was a Monday.
    return Array.from({ length: 7 }, (_, i) => format.format(new Date(Date.UTC(2024, 0, 1 + i))));
  }, [locale]);
  const fmt = (day) => shortDate.format(new Date(`${day}T00:00:00Z`));

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && Number(amount) > 0 && Number(amount) <= 10000;
  const result = useMemo(
    () => (valid ? computeDeadline({ system, start, amount: Number(amount), unit, direction: dir, country, daysOff, extend }) : null),
    [valid, system, start, amount, unit, dir, country, daysOff, extend],
  );

  const stepText = (step) => {
    const v = { ...step.values };
    for (const key of ['date', 'from', 'to', 'next', 'last']) if (v[key]) v[key] = fmt(v[key]);
    if (v.reason) v.reason = s.reasons[v.reason];
    if (v.unit) v.unit = s.unitNouns[v.unit];
    return fill(s.steps[step.key], v);
  };

  const remaining = useMemo(() => {
    if (!result || !today) return null;
    const diff = Math.round((new Date(`${result.last}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
    if (diff === 0) return s.remaining.today;
    return diff > 0 ? fill(s.remaining.future, { n: diff }) : fill(s.remaining.past, { n: -diff });
  }, [result, today, s.remaining]);

  const presets = PRESETS.filter((item) => item.system === system);
  const presetName = preset ? s.presets[preset] : '';

  function pickSystem(next) {
    setSystem(next);
    setPreset('');
    setCountry(null);
    if (!UNITS[next].includes(unit)) setUnit('days');
  }

  function pickPreset(id) {
    setPreset(id);
    const item = PRESETS.find((p) => p.id === id);
    if (!item) return;
    setAmount(String(item.amount));
    setUnit(item.unit);
    setDirection('after');
  }

  function summary() {
    const lines = [
      presetName || s.systems[system].name,
      `${s.startLabel[dir]}: ${fmt(start)}`,
      `${s.resultHeading}: ${longDate.format(new Date(`${result.last}T00:00:00Z`))}`,
      '',
      ...result.steps.map((step) => `- ${stepText(step)}`),
      `- ${s.notes[system]}`,
    ];
    return lines.join('\n');
  }

  const grid = result ? monthGrid(result.last) : [];
  const counted = (day) => {
    if (!result) return false;
    if (dir === 'before') return day > result.last && day < start;
    return day > start && day < result.last;
  };

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="panel-group">
            <div className="field">
              <label htmlFor="dl-system">{s.systemLabel}</label>
              <select id="dl-system" value={system} onChange={(event) => pickSystem(event.target.value)}>
                {SYSTEMS.map((id) => (
                  <option key={id} value={id}>
                    {s.systems[id].name}
                  </option>
                ))}
              </select>
              <small className="field-hint">{s.systems[system].hint}</small>
            </div>
            {presets.length > 0 && (
              <div className="field">
                <label htmlFor="dl-preset">{s.presetLabel}</label>
                <select id="dl-preset" value={preset} onChange={(event) => pickPreset(event.target.value)}>
                  <option value="">{s.presetCustom}</option>
                  {presets.map((item) => (
                    <option key={item.id} value={item.id}>
                      {s.presets[item.id]}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {backwardAllowed && (
              <div className="field">
                <span className="field-label">{s.directionLabel}</span>
                <div className="segmented dl-direction" role="radiogroup" aria-label={s.directionLabel}>
                  {['after', 'before'].map((id) => (
                    <label key={id} className={dir === id ? 'active' : ''}>
                      <input type="radio" name="dl-direction" className="visually-hidden" checked={dir === id} onChange={() => setDirection(id)} />
                      {s.directions[id]}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="dl-inputs">
              <div className="field">
                <label htmlFor="dl-start">{s.startLabel[dir]}</label>
                <input id="dl-start" type="date" value={start} onChange={(event) => setStart(event.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="dl-amount">{s.amountLabel}</label>
                <input
                  id="dl-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="10000"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setPreset('');
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="dl-unit">{s.unitLabel}</label>
                <select
                  id="dl-unit"
                  value={unit}
                  onChange={(event) => {
                    setUnit(event.target.value);
                    setPreset('');
                  }}
                >
                  {UNITS[system].map((id) => (
                    <option key={id} value={id}>
                      {s.units[id]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <small className="field-hint">{s.startHint[dir]}</small>
          </div>

          {result && (
            <div className="dl-result" aria-live="polite">
              <p className="dl-result__label">{s.resultHeading}</p>
              <p className="dl-result__date">{longDate.format(new Date(`${result.last}T00:00:00Z`))}</p>
              {remaining && <p className="dl-result__left">{remaining}</p>}
              <ol className="dl-steps">
                {result.steps.map((step, i) => (
                  <li key={i}>{stepText(step)}</li>
                ))}
              </ol>
              <p className="field-hint">{s.notes[system]}</p>
              <div className="tool-actions">
                <button
                  type="button"
                  className="contact-btn"
                  onClick={() =>
                    saveText(
                      toIcs({ title: fill(s.icsTitle, { name: presetName || s.systems[system].name }), description: summary(), day: result.last }),
                      `deadline-${result.last}.ics`,
                      'text/calendar',
                    )
                  }
                >
                  <TbCalendarPlus aria-hidden="true" /> {s.addToCalendar}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  onClick={async () => setNotice((await copyText(summary())) ? t.textCommon.copied : t.textCommon.copyFailed)}
                >
                  <TbClipboardCopy aria-hidden="true" /> {s.copy}
                </button>
              </div>
              {notice && (
                <p className="field-hint" role="status">
                  {notice}
                </p>
              )}
            </div>
          )}
          {!valid && <p className="form-status form-status--error">{s.invalid}</p>}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.closedHeading}</legend>
            {system === 'ro-custody' ? (
              <p className="field-hint">{s.custodyNoHolidays}</p>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="dl-country">{s.countryLabel}</label>
                  <select id="dl-country" value={country} onChange={(event) => setCountry(event.target.value)}>
                    <option value="">{s.countryNone}</option>
                    {regions.map((region) => (
                      <option key={region.code} value={region.code}>
                        {region.name}
                      </option>
                    ))}
                  </select>
                  <small className="field-hint">{s.countryHint}</small>
                </div>
                <form
                  className="anon-term"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (dayOff && !daysOff.includes(dayOff)) setDaysOff((old) => [...old, dayOff].sort());
                    setDayOff('');
                  }}
                >
                  <label htmlFor="dl-dayoff" className="visually-hidden">
                    {s.dayOffLabel}
                  </label>
                  <input id="dl-dayoff" type="date" value={dayOff} onChange={(event) => setDayOff(event.target.value)} />
                  <button type="submit" className="icon-btn" title={s.addDayOff} disabled={!dayOff}>
                    <TbPlus aria-hidden="true" />
                    <span className="visually-hidden">{s.addDayOff}</span>
                  </button>
                </form>
                <small className="field-hint">{s.dayOffHint}</small>
                {daysOff.length > 0 && (
                  <ul className="anon-terms">
                    {daysOff.map((day) => (
                      <li key={day}>
                        <span>{fmt(day)}</span>
                        <button type="button" className="icon-btn" title={s.remove} onClick={() => setDaysOff((old) => old.filter((x) => x !== day))}>
                          <TbX aria-hidden="true" />
                          <span className="visually-hidden">{s.remove}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {system === 'generic' && (
                  <label className="check-field">
                    <input type="checkbox" checked={extend} onChange={(event) => setExtend(event.target.checked)} />
                    {s.extendLabel}
                  </label>
                )}
              </>
            )}
          </fieldset>

          {result && (
            <div className="panel-group dl-calendar">
              <p className="dl-calendar__title">{monthTitle.format(new Date(`${result.last}T00:00:00Z`))}</p>
              <div className="dl-grid" role="presentation">
                {weekdayNames.map((name) => (
                  <span key={name} className="dl-grid__head">
                    {name}
                  </span>
                ))}
                {grid.map((day, i) => {
                  if (!day) return <span key={i} />;
                  const classes = ['dl-day'];
                  if (system !== 'ro-custody' && isClosed(day, country, new Set(daysOff))) classes.push('dl-day--closed');
                  if (counted(day)) classes.push('dl-day--counted');
                  if (day === start) classes.push('dl-day--start');
                  if (day === result.last) classes.push('dl-day--last');
                  const holiday = holidaysOf(country, Number(day.slice(0, 4))).has(day);
                  return (
                    <span key={day} className={classes.join(' ')} title={holiday ? s.reasons.holiday : undefined}>
                      {Number(day.slice(8))}
                    </span>
                  );
                })}
              </div>
              <ul className="dl-legend">
                <li>
                  <span className="dl-day dl-day--start" aria-hidden="true" /> {s.legend.start}
                </li>
                <li>
                  <span className="dl-day dl-day--counted" aria-hidden="true" /> {s.legend.counted}
                </li>
                <li>
                  <span className="dl-day dl-day--closed" aria-hidden="true" /> {s.legend.closed}
                </li>
                <li>
                  <span className="dl-day dl-day--last" aria-hidden="true" /> {s.legend.last}
                </li>
              </ul>
            </div>
          )}
          <p className="field-hint">{s.disclaimer}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
