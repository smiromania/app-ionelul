import { useMemo, useState, useSyncExternalStore } from 'react';
import { TbClipboardCopy, TbX } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText } from '../../tools/files';
import {
  dayShift,
  formatWall,
  fromInputValue,
  localZone,
  offsetLabel,
  offsetMinutes,
  relative,
  supportedZones,
  timestampToMs,
  toInputValue,
} from '../../tools/time';

const TOOL = tools.find((tool) => tool.id === 'timestamp-converter');
const ZONES = supportedZones();
const DEFAULT_TARGETS = ['UTC', 'Europe/Bucharest', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'];
/** Seconds since the epoch; 0 on the server so the prerendered page never shows a time. */
const subscribe = (tick) => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
};

function Row({ label, value, onCopy }) {
  return (
    <li className="ts-row">
      <span>{label}</span>
      <code>{value}</code>
      <button type="button" className="icon-btn" title={onCopy.label} onClick={() => onCopy.run(value)}>
        <TbClipboardCopy aria-hidden="true" />
        <span className="visually-hidden">{onCopy.label}</span>
      </button>
    </li>
  );
}

export default function TimestampConverter() {
  const { locale, t } = useI18n();
  const s = t.timestamp;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const now = useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 1000),
    () => 0,
  );
  const ready = now > 0;
  const nowMs = now * 1000;
  const local = ready ? localZone() : 'UTC';
  const [tab, setTab] = useState('timestamp');
  const [zoneChoice, setZone] = useState(null);
  const zone = zoneChoice ?? local;
  const [input, setInput] = useState('');
  const [unit, setUnit] = useState('auto');
  const [wallChoice, setWall] = useState(null);
  const [targets, setTargets] = useState(DEFAULT_TARGETS);
  const [notice, setNotice] = useState(null);

  const copy = {
    label: s.copy,
    run: async (value) => {
      setNotice((await copyText(String(value))) ? s.copied : t.textCommon.copyFailed);
      setTimeout(() => setNotice(null), 2000);
    },
  };

  const parsed = useMemo(() => timestampToMs(input, unit), [input, unit]);
  const wall = wallChoice ?? (ready ? toInputValue(nowMs, zone) : '');
  const wallMs = fromInputValue(wall, zone);

  // The zone list depends on the browser, so the server renders only the current zone.
  const zoneOptions = (ready ? ZONES : [zone]).map((id) => (
    <option key={id} value={id}>
      {id.replace(/_/g, ' ')}
    </option>
  ));

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div>
        <div className="pdf-main">
          <div className="panel-group ts-now">
            <h2 className="panel-group__title">{s.nowTitle}</h2>
            {ready ? (
              <ul className="ts-list">
                <Row label={s.seconds} value={now} onCopy={copy} />
                <Row label={s.milliseconds} value={nowMs} onCopy={copy} />
                <Row label={s.iso} value={new Date(nowMs).toISOString()} onCopy={copy} />
              </ul>
            ) : (
              <p className="field-hint">…</p>
            )}
          </div>

          <fieldset className="panel-group">
            <legend>{s.zoneTitle}</legend>
            <div className="field">
              <label htmlFor="ts-zone">{tab === 'zones' ? s.sourceZone : s.zone}</label>
              <select
                id="ts-zone"
                value={zone}
                onChange={(event) => {
                  setZone(event.target.value);
                  setWall(null);
                }}
              >
                {zoneOptions}
              </select>
            </div>
            <small className="field-hint">{s.zoneHint.replace('{zone}', local)}</small>
          </fieldset>

          <div
            className="segmented scan-modes"
            role="tablist"
            aria-label={s.tabsLabel}
            style={{ gridTemplateColumns: 'repeat(2, 1fr)', maxWidth: 480 }}
          >
            {['timestamp', 'zones'].map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'active' : ''}
                onClick={() => setTab(id)}
              >
                {s.tabs[id]}
              </button>
            ))}
          </div>

          {tab === 'timestamp' && (
            <>
              <div className="panel-group">
                <h2 className="panel-group__title">{s.toDate}</h2>
                <div className="field">
                  <label htmlFor="ts-input">{s.timestampLabel}</label>
                  <input
                    id="ts-input"
                    className="rx-pattern"
                    inputMode="numeric"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder={ready ? String(now) : ''}
                    autoComplete="off"
                  />
                </div>
                <div className="field">
                  <label htmlFor="ts-unit">{s.unit}</label>
                  <select id="ts-unit" value={unit} onChange={(event) => setUnit(event.target.value)}>
                    {['auto', 's', 'ms', 'us', 'ns'].map((id) => (
                      <option key={id} value={id}>
                        {s.units[id]}
                      </option>
                    ))}
                  </select>
                </div>
                {input.trim() && !parsed && (
                  <p className="field-hint rx-error" role="alert">
                    {s.invalid}
                  </p>
                )}
                {parsed && (
                  <ul className="ts-list" aria-live="polite">
                    <Row label={s.detected} value={s.units[parsed.unit]} onCopy={copy} />
                    <Row label={s.utc} value={`${formatWall(parsed.ms, 'UTC')} UTC`} onCopy={copy} />
                    <Row
                      label={zone.replace(/_/g, ' ')}
                      value={`${formatWall(parsed.ms, zone)} (${offsetLabel(offsetMinutes(parsed.ms, zone))})`}
                      onCopy={copy}
                    />
                    <Row label={s.isoLabel} value={new Date(parsed.ms).toISOString()} onCopy={copy} />
                    <Row label={s.relative} value={relative(parsed.ms, nowMs, locale)} onCopy={copy} />
                  </ul>
                )}
              </div>

              <div className="panel-group">
                <h2 className="panel-group__title">{s.toTimestamp}</h2>
                <div className="field">
                  <label htmlFor="ts-date">{s.dateLabel}</label>
                  <input id="ts-date" type="datetime-local" step="1" value={wall} onChange={(event) => setWall(event.target.value)} />
                </div>
                {wallMs !== null && (
                  <ul className="ts-list" aria-live="polite">
                    <Row label={s.seconds} value={Math.floor(wallMs / 1000)} onCopy={copy} />
                    <Row label={s.milliseconds} value={wallMs} onCopy={copy} />
                    <Row label={s.isoLabel} value={new Date(wallMs).toISOString()} onCopy={copy} />
                  </ul>
                )}
              </div>
            </>
          )}

          {tab === 'zones' && (
            <div className="panel-group">
              <h2 className="panel-group__title">{s.convertTitle}</h2>
              <div className="field">
                <label htmlFor="tz-date">{s.dateLabel}</label>
                <input id="tz-date" type="datetime-local" step="1" value={wall} onChange={(event) => setWall(event.target.value)} />
              </div>
              {wallChoice !== null && (
                <button type="button" className="text-btn" onClick={() => setWall(null)}>
                  {s.useNow}
                </button>
              )}
              {wallMs !== null && (
                <ul className="ts-zones">
                  {targets.map((id) => (
                    <li key={id}>
                      <div>
                        <strong>{id.replace(/_/g, ' ')}</strong>
                        <small>
                          {offsetLabel(offsetMinutes(wallMs, id))}
                          {dayShift(wallMs, zone, id) !== 0 &&
                            ` · ${s.dayShift.replace('{n}', (dayShift(wallMs, zone, id) > 0 ? '+' : '') + dayShift(wallMs, zone, id))}`}
                        </small>
                      </div>
                      <code>{formatWall(wallMs, id)}</code>
                      <button
                        type="button"
                        className="icon-btn"
                        title={s.remove}
                        onClick={() => setTargets((list) => list.filter((x) => x !== id))}
                      >
                        <TbX aria-hidden="true" />
                        <span className="visually-hidden">{s.remove}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="field">
                <label htmlFor="tz-add">{s.addZone}</label>
                <select
                  id="tz-add"
                  value=""
                  onChange={(event) => {
                    const id = event.target.value;
                    if (id && !targets.includes(id)) setTargets((list) => [...list, id]);
                  }}
                >
                  <option value="">{s.chooseZone}</option>
                  {zoneOptions}
                </select>
              </div>
            </div>
          )}
          <small className="field-hint" role="status">
            {notice}
          </small>
          <p className="field-hint">{s.privacy}</p>
        </div>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
