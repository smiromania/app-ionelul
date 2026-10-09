import { useMemo, useState, useSyncExternalStore } from 'react';
import { TbArrowsExchange, TbClipboardCopy, TbRefresh } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { POPULAR, currencyName, loadRates } from '../../tools/currency';
import { copyText } from '../../tools/files';
import { CATEGORIES, CATEGORY_IDS, convert, convertCurrency, formatValue, parseInput, unitName } from '../../tools/units';

const TOOL = tools.find((tool) => tool.id === 'unit-converter');
const subscribe = () => () => {};

export default function UnitConverter() {
  const { locale, t } = useI18n();
  const s = t.unitConverter;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [category, setCategory] = useState('length');
  const [text, setText] = useState('1');
  const [units, setUnits] = useState({ from: null, to: null });
  const [money, setMoney] = useState({ from: null, to: null });
  const [rates, setRates] = useState({ status: 'idle', data: null });
  const [notice, setNotice] = useState(null);
  const isCurrency = category === 'currency';

  function fetchRates() {
    setRates((old) => ({ ...old, status: 'loading' }));
    loadRates().then(
      (data) => setRates({ status: 'ready', data }),
      () => setRates({ status: 'error', data: null }),
    );
  }

  const list = isCurrency ? [] : CATEGORIES[category];
  const fromId = units.from ?? list[0]?.id;
  const toId = units.to ?? list[1]?.id ?? list[0]?.id;
  const value = parseInput(text);

  const codes = useMemo(() => {
    if (!rates.data) return [];
    const all = Object.keys(rates.data.rates).sort();
    return [...POPULAR.filter((code) => all.includes(code)), ...all.filter((code) => !POPULAR.includes(code))];
  }, [rates.data]);
  const fromCode = money.from ?? 'EUR';
  const toCode = money.to ?? (locale === 'ro' ? 'RON' : 'USD');

  function swap() {
    if (isCurrency) setMoney({ from: toCode, to: fromCode });
    else setUnits({ from: toId, to: fromId });
  }

  function pick(id) {
    setCategory(id);
    setUnits({ from: null, to: null });
    if (id === 'currency' && rates.status === 'idle') fetchRates();
  }

  const moneyFormat = (amount, code) => {
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: code,
        maximumFractionDigits: Math.abs(amount) < 1 ? 6 : 2,
      }).format(amount);
    } catch {
      return `${formatValue(amount, locale)} ${code}`;
    }
  };

  let result = null;
  let rows = [];
  if (ready && value !== null) {
    if (isCurrency) {
      if (rates.data?.rates[fromCode] && rates.data.rates[toCode])
        result = moneyFormat(convertCurrency(rates.data.rates, fromCode, toCode, value), toCode);
    } else {
      result = `${formatValue(convert(category, fromId, toId, value), locale)} ${list.find((unit) => unit.id === toId).symbol}`;
      rows = list.map((unit) => ({ unit, text: formatValue(convert(category, fromId, unit.id, value), locale) }));
    }
  }
  const unitLabel = (unit) => `${unit.symbol} · ${unitName(unit, locale)}`;
  const rateLine =
    isCurrency && rates.data?.rates[fromCode] && rates.data.rates[toCode]
      ? `1 ${fromCode} = ${formatValue(convertCurrency(rates.data.rates, fromCode, toCode, 1), locale)} ${toCode}`
      : null;

  async function copy(valueToCopy) {
    setNotice((await copyText(valueToCopy)) ? s.copied : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  }

  const currencyOptions = (
    <>
      <optgroup label={s.popular}>
        {codes
          .filter((code) => POPULAR.includes(code))
          .map((code) => (
            <option key={code} value={code}>
              {code} – {currencyName(code, locale)}
            </option>
          ))}
      </optgroup>
      <optgroup label={s.allCurrencies}>
        {codes
          .filter((code) => !POPULAR.includes(code))
          .map((code) => (
            <option key={code} value={code}>
              {code} – {currencyName(code, locale)}
            </option>
          ))}
      </optgroup>
    </>
  );

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="cc-buttons uc-categories" role="tablist" aria-label={s.categoryLabel}>
        {CATEGORY_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={category === id}
            className={`cc-btn${category === id ? ' active' : ''}`}
            onClick={() => pick(id)}
          >
            {s.categories[id]}
          </button>
        ))}
      </div>

      <div className="qc">
        <div className="panel-group uc-form">
          <div className="field">
            <label htmlFor="uc-value">{s.value}</label>
            <input
              id="uc-value"
              className="rx-pattern"
              inputMode="decimal"
              value={text}
              onChange={(event) => setText(event.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="uc-pair">
            <div className="field">
              <label htmlFor="uc-from">{s.from}</label>
              {isCurrency ? (
                <select
                  id="uc-from"
                  value={fromCode}
                  disabled={!codes.length}
                  onChange={(event) => setMoney({ from: event.target.value, to: toCode })}
                >
                  {codes.length ? currencyOptions : <option>{fromCode}</option>}
                </select>
              ) : (
                <select id="uc-from" value={fromId} onChange={(event) => setUnits({ from: event.target.value, to: toId })}>
                  {list.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unitLabel(unit)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <button type="button" className="icon-btn uc-swap" title={s.swap} onClick={swap}>
              <TbArrowsExchange aria-hidden="true" />
              <span className="visually-hidden">{s.swap}</span>
            </button>
            <div className="field">
              <label htmlFor="uc-to">{s.to}</label>
              {isCurrency ? (
                <select
                  id="uc-to"
                  value={toCode}
                  disabled={!codes.length}
                  onChange={(event) => setMoney({ from: fromCode, to: event.target.value })}
                >
                  {codes.length ? currencyOptions : <option>{toCode}</option>}
                </select>
              ) : (
                <select id="uc-to" value={toId} onChange={(event) => setUnits({ from: fromId, to: event.target.value })}>
                  {list.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unitLabel(unit)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="uc-result" aria-live="polite">
            <span>{s.result}</span>
            <strong>{result ?? (value === null && text.trim() ? s.invalid : '–')}</strong>
            <button type="button" className="icon-btn" title={s.copy} disabled={!result} onClick={() => copy(result)}>
              <TbClipboardCopy aria-hidden="true" />
              <span className="visually-hidden">{s.copy}</span>
            </button>
          </div>
          {rateLine && <small className="field-hint">{rateLine}</small>}
          {notice && (
            <small className="field-hint" role="status">
              {notice}
            </small>
          )}
        </div>

        {isCurrency && (
          <div className="panel-group">
            {rates.status === 'loading' && <p className="field-hint">{s.rates.loading}</p>}
            {rates.status === 'error' && (
              <>
                <p className="form-status form-status--error" role="alert">
                  {s.rates.failed}
                </p>
                <button type="button" className="social-btn" onClick={fetchRates}>
                  <TbRefresh aria-hidden="true" /> {s.rates.retry}
                </button>
              </>
            )}
            {rates.data && (
              <small className="field-hint">
                {s.rates.asOf.replace('{date}', rates.data.date)}
                {rates.data.stale ? ` ${s.rates.stale}` : ''}
              </small>
            )}
            <small className="field-hint">{s.rates.note}</small>
          </div>
        )}

        {!isCurrency && rows.length > 0 && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.all}</h2>
            <ul className="ts-list">
              {rows.map(({ unit, text: shown }) => (
                <li key={unit.id} className="ts-row">
                  <span>{unitName(unit, locale)}</span>
                  <code>
                    {shown} {unit.symbol}
                  </code>
                  <button type="button" className="icon-btn" title={s.copy} onClick={() => copy(shown)}>
                    <TbClipboardCopy aria-hidden="true" />
                    <span className="visually-hidden">{s.copy}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="field-hint">{isCurrency ? s.privacyCurrency : s.privacy}</p>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
