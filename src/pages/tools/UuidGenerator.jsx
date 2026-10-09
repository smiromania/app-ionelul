import { useMemo, useState, useSyncExternalStore } from 'react';
import { TbDownload, TbRefresh } from 'react-icons/tb';
import RangeField from '../../components/tool/RangeField';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveText } from '../../tools/files';
import { NIL, formatUuid, inspectUuid, uuidV4, uuidV7 } from '../../tools/text/uuid';

const TOOL = tools.find((tool) => tool.id === 'uuid-generator');
/** Random output is made on the client only, so the prerendered HTML never contains one. */
const subscribe = () => () => {};

export default function UuidGenerator() {
  const { locale, t } = useI18n();
  const s = t.uuid;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  const [version, setVersion] = useState('v4');
  const [count, setCount] = useState(5);
  const [format, setFormat] = useState({ upper: false, hyphens: true, braces: false });
  const [nonce, setNonce] = useState(0);
  const [check, setCheck] = useState('');

  const list = useMemo(() => {
    void nonce;
    if (!isClient) return [];
    if (version === 'nil') return [NIL];
    const make = version === 'v7' ? uuidV7 : uuidV4;
    return Array.from({ length: count }, make);
  }, [isClient, version, count, nonce]);
  const text = list.map((uuid) => formatUuid(uuid, format)).join('\n');
  const info = check.trim() ? inspectUuid(check) : undefined;
  const setFlag = (key) => (event) => setFormat((f) => ({ ...f, [key]: event.target.checked }));

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <TextEditor id="uuid-out" label={s.output} value={text} onChange={() => {}} rows={Math.min(14, Math.max(4, list.length + 1))} readOnly />
          <div className="tool-actions">
            <button type="button" className="contact-btn" onClick={() => setNonce((n) => n + 1)}>
              <TbRefresh aria-hidden="true" /> {s.generate}
            </button>
            <button type="button" className="social-btn" disabled={!text} onClick={() => saveText(text, 'uuids.txt')}>
              <TbDownload aria-hidden="true" /> {s.download}
            </button>
          </div>

          <div className="panel-group">
            <h2 className="panel-group__title">{s.checkTitle}</h2>
            <div className="field">
              <label htmlFor="uuid-check">{s.checkLabel}</label>
              <input id="uuid-check" className="rx-pattern" value={check} onChange={(event) => setCheck(event.target.value)} spellCheck={false} autoComplete="off" />
            </div>
            {info === null && (
              <p className="field-hint rx-error" role="status">
                {s.invalid}
              </p>
            )}
            {info && (
              <ul className="rx-groups" role="status">
                <li>
                  <span>{s.canonical}</span> <code>{info.canonical}</code>
                </li>
                <li>
                  <span>{s.versionResult}</span> <code>{info.isNil ? s.nil : info.version}</code>
                </li>
                <li>
                  <span>{s.variantLabel}</span> <code>{s.variants[info.variant]}</code>
                </li>
                {info.time && (
                  <li>
                    <span>{s.created}</span> <code>{info.time.toISOString()}</code>
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.options}</legend>
            <div className="segmented scan-modes" role="tablist" aria-label={s.versionLabel} style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {['v4', 'v7', 'nil'].map((id) => (
                <button key={id} type="button" role="tab" aria-selected={version === id} className={version === id ? 'active' : ''} onClick={() => setVersion(id)}>
                  {s.versions[id]}
                </button>
              ))}
            </div>
            <small className="field-hint">{s.versionHints[version]}</small>
            {version !== 'nil' && <RangeField label={s.count} value={count} min={1} max={100} onChange={setCount} />}
            <label className="check-field">
              <input type="checkbox" checked={format.upper} onChange={setFlag('upper')} />
              {s.upper}
            </label>
            <label className="check-field">
              <input type="checkbox" checked={format.hyphens} onChange={setFlag('hyphens')} />
              {s.hyphens}
            </label>
            <label className="check-field">
              <input type="checkbox" checked={format.braces} onChange={setFlag('braces')} />
              {s.braces}
            </label>
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
