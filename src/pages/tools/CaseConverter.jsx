import { useState } from 'react';
import { TbArrowBackUp, TbDownload } from 'react-icons/tb';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveText } from '../../tools/files';
import { CASES, CLEANUPS } from '../../tools/text/cases';

const TOOL = tools.find((tool) => tool.id === 'case-converter');

/** Button groups; each label doubles as an example of the case. */
const GROUPS = {
  text: ['upper', 'lower', 'sentence', 'title', 'capitalize', 'inverse', 'alternating'],
  code: ['camel', 'pascal', 'snake', 'constant', 'kebab', 'dot'],
};

export default function CaseConverter() {
  const { locale, t } = useI18n();
  const s = t.caseConverter;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [text, setText] = useState('');
  const [history, setHistory] = useState([]);
  const [last, setLast] = useState(null);

  function apply(id, fn) {
    if (!text) return;
    const next = fn(text, locale);
    if (next === text) return;
    setHistory((h) => [...h.slice(-49), text]);
    setText(next);
    setLast(id);
  }

  function undo() {
    if (!history.length) return;
    setText(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
    setLast(null);
  }

  const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <TextEditor
            id="cc-text"
            label={s.label}
            value={text}
            onChange={(value) => {
              setText(value);
              setLast(null);
            }}
            rows={16}
            placeholder={s.placeholder}
          >
            <small className="field-hint">{s.counts.replace('{chars}', [...text].length).replace('{words}', words)}</small>
          </TextEditor>
          <div className="tool-actions">
            <button type="button" className="social-btn" onClick={undo} disabled={!history.length}>
              <TbArrowBackUp aria-hidden="true" /> {s.undo}
            </button>
            <button type="button" className="social-btn" onClick={() => saveText(text, 'text.txt')} disabled={!text}>
              <TbDownload aria-hidden="true" /> {s.download}
            </button>
          </div>
        </div>

        <aside className="bgr-panel">
          {Object.entries(GROUPS).map(([group, ids]) => (
            <div key={group} className="panel-group">
              <h2 className="panel-group__title">{s.groups[group]}</h2>
              <div className="cc-buttons">
                {ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`cc-btn${last === id ? ' active' : ''}`}
                    disabled={!text}
                    onClick={() => apply(id, CASES[id])}
                  >
                    {s.cases[id]}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="panel-group">
            <h2 className="panel-group__title">{s.groups.cleanup}</h2>
            <div className="cc-buttons cc-buttons--wide">
              {Object.keys(CLEANUPS).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`cc-btn${last === id ? ' active' : ''}`}
                  disabled={!text}
                  title={s.cleanupHints[id]}
                  onClick={() => apply(id, CLEANUPS[id])}
                >
                  {s.cleanups[id]}
                </button>
              ))}
            </div>
          </div>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
