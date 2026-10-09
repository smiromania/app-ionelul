import { useMemo, useState } from 'react';
import { TbArrowBigDownLines, TbClipboardCopy, TbDownload, TbEraser, TbSparkles, TbTool } from 'react-icons/tb';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveText } from '../../tools/files';
import { addDiacritics, fixCedilla, loadTable, removeDiacritics } from '../../tools/text/diacritics';

const TOOL = tools.find((tool) => tool.id === 'romanian-diacritics');

export default function Diacritics() {
  const { locale, t } = useI18n();
  const s = t.diacritics;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [text, setText] = useState('');
  // { kind: 'add', tokens, picks } | { kind: 'fix' | 'remove', text, count }
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  async function runAdd() {
    setError(null);
    setBusy(true);
    try {
      const table = await loadTable();
      // Old cedilla letters are fixed along the way.
      const tokens = addDiacritics(fixCedilla(text).text, table);
      setResult({ kind: 'add', tokens, picks: tokens.map((token) => token.pick ?? 0) });
    } catch (e) {
      console.error(e);
      setError(s.loadError);
    } finally {
      setBusy(false);
    }
  }

  const output = useMemo(() => {
    if (!result) return '';
    if (result.kind !== 'add') return result.text;
    return result.tokens.map((token, i) => (token.options ? token.options[result.picks[i]] : token.text)).join('');
  }, [result]);

  const summary = useMemo(() => {
    if (!result) return null;
    if (result.kind !== 'add') return (result.kind === 'fix' ? s.fixed : s.removed).replace('{n}', result.count);
    const changed = result.tokens.filter((token, i) => token.options && result.picks[i] !== 0).length;
    const check = result.tokens.filter((token) => token.ambiguous).length;
    return s.added.replace('{n}', changed).replace('{check}', check);
  }, [result, s]);

  function cycle(i) {
    setResult((r) => {
      const picks = [...r.picks];
      picks[i] = (picks[i] + 1) % r.tokens[i].options.length;
      return { ...r, picks };
    });
  }

  const flash = (message) => {
    setNotice(message);
    setTimeout(() => setNotice(null), 2500);
  };

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <TextEditor
            id="dia-text"
            label={s.label}
            value={text}
            onChange={(value) => {
              setText(value);
              setResult(null);
            }}
            rows={10}
            placeholder={s.placeholder}
          />
          <div className="tool-actions">
            <button type="button" className="contact-btn" disabled={!text.trim() || busy} onClick={runAdd}>
              <TbSparkles aria-hidden="true" /> {busy ? s.loading : s.actions.add}
            </button>
            <button type="button" className="social-btn" disabled={!text} onClick={() => setResult({ kind: 'fix', ...fixCedilla(text) })}>
              <TbTool aria-hidden="true" /> {s.actions.fix}
            </button>
            <button type="button" className="social-btn" disabled={!text} onClick={() => setResult({ kind: 'remove', ...removeDiacritics(text) })}>
              <TbEraser aria-hidden="true" /> {s.actions.remove}
            </button>
          </div>
          {error && (
            <p className="form-status form-status--error" role="alert">
              {error}
            </p>
          )}

          {result && (
            <div className="dia-result">
              <div className="text-editor__head">
                <h2 className="panel-group__title">{s.result}</h2>
                <p className="field-hint" role="status">
                  {summary}
                </p>
              </div>
              {result.kind === 'add' ? (
                <>
                  <div className="dia-output" lang="ro">
                    {result.tokens.map((token, i) =>
                      token.options ? (
                        <button
                          key={i}
                          type="button"
                          className={`dia-word${result.picks[i] !== 0 ? ' dia-word--changed' : ''}${token.ambiguous ? ' dia-word--check' : ''}`}
                          title={token.options.join(' / ')}
                          onClick={() => cycle(i)}
                        >
                          {token.options[result.picks[i]]}
                        </button>
                      ) : (
                        <span key={i}>{token.text}</span>
                      ),
                    )}
                  </div>
                  <p className="field-hint">
                    <span className="dia-legend dia-word--changed">{s.legend.changed}</span>{' '}
                    <span className="dia-legend dia-word--check">{s.legend.check}</span> {s.legend.click}
                  </p>
                </>
              ) : (
                <textarea className="dia-plain" readOnly rows={10} value={output} aria-label={s.result} />
              )}
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={async () => flash((await copyText(output)) ? t.textCommon.copied : t.textCommon.copyFailed)}>
                  <TbClipboardCopy aria-hidden="true" /> {t.textCommon.copy}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  onClick={() => {
                    setText(output);
                    setResult(null);
                  }}
                >
                  <TbArrowBigDownLines aria-hidden="true" style={{ transform: 'rotate(180deg)' }} /> {s.actions.useResult}
                </button>
                <button type="button" className="social-btn" onClick={() => saveText(output, 'text.txt')}>
                  <TbDownload aria-hidden="true" /> {s.actions.download}
                </button>
              </div>
              {notice && (
                <p className="field-hint" role="status">
                  {notice}
                </p>
              )}
            </div>
          )}
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <h2 className="panel-group__title">{s.tips.heading}</h2>
            <ul className="dia-tips">
              {s.tips.items.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="diacritics" how={s.how} faq={s.faq} />
    </section>
  );
}
