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
import { lorem } from '../../tools/text/lorem';

const TOOL = tools.find((tool) => tool.id === 'lorem-ipsum');
const MAX = { paragraphs: 30, sentences: 100, words: 1000 };
const subscribe = () => () => {};

export default function LoremIpsum() {
  const { locale, t } = useI18n();
  const s = t.lorem;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  const [unit, setUnit] = useState('paragraphs');
  const [count, setCount] = useState(3);
  const [classic, setClassic] = useState(true);
  const [html, setHtml] = useState(false);
  const [nonce, setNonce] = useState(0);

  const text = useMemo(() => {
    void nonce;
    return isClient ? lorem(unit, Math.min(count, MAX[unit]), { classic, html }) : '';
  }, [isClient, unit, count, classic, html, nonce]);
  const words = text ? text.split(/\s+/).length : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <TextEditor id="lorem-out" label={s.output} value={text} onChange={() => {}} rows={14} readOnly>
            <small className="field-hint">{s.counts.replace('{words}', words).replace('{chars}', text.length)}</small>
          </TextEditor>
          <div className="tool-actions">
            <button type="button" className="contact-btn" onClick={() => setNonce((n) => n + 1)}>
              <TbRefresh aria-hidden="true" /> {s.generate}
            </button>
            <button type="button" className="social-btn" disabled={!text} onClick={() => saveText(text, html ? 'lorem.html' : 'lorem.txt', html ? 'text/html' : 'text/plain')}>
              <TbDownload aria-hidden="true" /> {s.download}
            </button>
          </div>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.options}</legend>
            <div className="segmented scan-modes" role="tablist" aria-label={s.unitLabel} style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {Object.keys(MAX).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={unit === id}
                  className={unit === id ? 'active' : ''}
                  onClick={() => {
                    setUnit(id);
                    setCount((c) => Math.min(c, MAX[id]));
                  }}
                >
                  {s.units[id]}
                </button>
              ))}
            </div>
            <RangeField label={s.count} value={Math.min(count, MAX[unit])} min={1} max={MAX[unit]} onChange={setCount} />
            <label className="check-field">
              <input type="checkbox" checked={classic} onChange={(event) => setClassic(event.target.checked)} />
              {s.classic}
            </label>
            {unit === 'paragraphs' && (
              <label className="check-field">
                <input type="checkbox" checked={html} onChange={(event) => setHtml(event.target.checked)} />
                {s.html}
              </label>
            )}
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
