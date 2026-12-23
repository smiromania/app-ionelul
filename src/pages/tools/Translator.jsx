import { useEffect, useMemo, useRef, useState } from 'react';
import { TbArrowsExchange, TbDownload, TbFileText, TbLanguage, TbLoader2, TbPlayerStop } from 'react-icons/tb';
import RangeField from '../../components/tool/RangeField';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useIsClient from '../../hooks/useIsClient';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { isLowMemoryDevice } from '../../tools/device';
import { saveText } from '../../tools/files';
import { DOCUMENT_ACCEPT } from '../../tools/translate/extract';
import { LANGUAGES, M2M, detectLanguage, route, routeSize } from '../../tools/translate/languages';

const TOOL = tools.find((tool) => tool.id === 'translator');
const MODES = ['translate', 'summarize'];
/** Longest text translated at once: about 40 pages, which takes a while on a laptop already. */
const MAX_CHARS = 100_000;

export default function Translator() {
  const { locale, t } = useI18n();
  const s = t.translator;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('translate');
  const [text, setText] = useState('');
  const [source, setSource] = useState('auto');
  const [target, setTarget] = useState(() => (locale === 'en' ? 'ro' : 'en'));
  const [share, setShare] = useState(25);
  const [summaryTarget, setSummaryTarget] = useState('');
  const [output, setOutput] = useState('');
  const [status, setStatus] = useState(null); // null | { stage: 'file' | 'download' | 'translate', ... } | { stage: 'error', message }
  useJobActivity(status !== null && status.stage !== 'error');
  const [fileName, setFileName] = useState(null);
  const translator = useRef(null);
  const runRef = useRef(0);

  useEffect(() => () => translator.current?.terminate(), []);

  const names = useMemo(() => {
    let display = null;
    try {
      display = new Intl.DisplayNames([locale], { type: 'language' });
    } catch {
      display = null;
    }
    return Object.fromEntries(LANGUAGES.map((code) => [code, display?.of(code) ?? code]));
  }, [locale]);
  const detected = useMemo(() => detectLanguage(text), [text]);
  const from = source === 'auto' ? detected : source;
  const to = mode === 'translate' ? target : summaryTarget;
  const lowMemory = useIsClient() && isLowMemoryDevice();
  // null: only M2M100 covers the pair, and this phone cannot hold it.
  const steps = from && to && from !== to ? route(from, to, { lowMemory }) : [];
  const viaEnglish = steps?.length === 2;

  async function openDocument(file) {
    if (!file) return;
    setStatus({ stage: 'file' });
    try {
      const { extractText } = await import('../../tools/translate/extract');
      const content = await extractText(file);
      setText(content);
      setFileName(file.name.replace(/\.[^.]+$/, ''));
      setOutput('');
      setStatus(null);
    } catch (error) {
      console.error(error);
      setStatus({ stage: 'error', message: error.code === 'empty' ? s.noText : s.fileError });
    }
  }

  async function translateText(input, language, steps) {
    if (!steps.length) return input;
    if (!translator.current) {
      const { createTranslator } = await import('../../tools/translate/client');
      translator.current = createTranslator({
        onDownload: ({ loaded, total }) => setStatus({ stage: 'download', pct: Math.round((loaded / total) * 100) }),
        onProgress: ({ done, total }) => setStatus({ stage: 'translate', done, total }),
      });
    }
    const { fromChunks, toChunks } = await import('../../tools/translate/client');
    const { chunks, lines } = toChunks(input, language);
    const translated = await translator.current.translate(chunks, steps);
    return fromChunks(translated, lines);
  }

  async function run() {
    const run = ++runRef.current;
    setOutput('');
    if (!from) {
      setStatus({ stage: 'error', message: s.pickSource });
      return;
    }
    setStatus({ stage: 'translate', done: 0, total: 0 });
    try {
      let result;
      if (mode === 'summarize') {
        const { summarize } = await import('../../tools/translate/summarize');
        const picked = summarize(text, { share: share / 100, language: from });
        result = await translateText(picked.map((sentence) => `• ${sentence}`).join('\n'), from, steps);
      } else result = await translateText(text, from, steps);
      if (runRef.current !== run) return;
      setOutput(result);
      setStatus(null);
    } catch (error) {
      if (runRef.current !== run || error.message === 'cancelled') return;
      console.error(error);
      setStatus({ stage: 'error', message: s.error });
    }
  }

  function stop() {
    runRef.current++;
    translator.current?.terminate();
    translator.current = null;
    setStatus(null);
  }

  const busy = status && status.stage !== 'error';
  const tooLong = text.length > MAX_CHARS;
  const sameLanguage = mode === 'translate' && from && from === target;
  const statusText = !busy
    ? null
    : status.stage === 'file'
      ? s.reading
      : status.stage === 'download'
        ? s.downloading.replace('{pct}', status.pct)
        : status.total
          ? s.translating.replace('{done}', status.done).replace('{total}', status.total)
          : s.working;

  const languageOptions = (codes) =>
    codes.map((code) => (
      <option key={code} value={code}>
        {names[code]}
      </option>
    ));

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented rxg-modes" role="radiogroup" aria-label={s.modeLabel}>
            {MODES.map((key) => (
              <label key={key} className={mode === key ? 'active' : ''}>
                <input type="radio" name="tr-mode" value={key} checked={mode === key} onChange={() => setMode(key)} className="visually-hidden" disabled={busy} />
                {s.modes[key]}
              </label>
            ))}
          </div>

          <TextEditor id="tr-source" label={s.source} value={text} onChange={setText} rows={10} placeholder={s.sourcePlaceholder}>
            <div className="text-btn-row">
              <label className="text-btn">
                <TbFileText aria-hidden="true" /> {s.openDocument}
                <input
                  type="file"
                  accept={DOCUMENT_ACCEPT}
                  className="visually-hidden"
                  disabled={busy}
                  onChange={(event) => {
                    openDocument(event.target.files[0]);
                    event.target.value = '';
                  }}
                />
              </label>
              <small className="field-hint">
                {s.count.replace('{n}', text.length.toLocaleString(locale))}
                {source === 'auto' && text.trim() && ` · ${detected ? s.detected.replace('{language}', names[detected]) : s.notDetected}`}
              </small>
            </div>
          </TextEditor>
          {tooLong && <p className="form-status form-status--error">{s.tooLong.replace('{max}', MAX_CHARS.toLocaleString(locale))}</p>}

          {(output || busy) && (
            <TextEditor id="tr-output" label={mode === 'translate' ? s.translation : s.summary} value={output} onChange={() => {}} rows={10} readOnly>
              {output && (
                <div className="text-btn-row">
                  <button type="button" className="text-btn" onClick={() => saveText(output, `${fileName ?? 'text'}-${mode === 'translate' ? to : 'summary'}.txt`)}>
                    <TbDownload aria-hidden="true" /> {s.download}
                  </button>
                </div>
              )}
            </TextEditor>
          )}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{mode === 'translate' ? s.languages : s.summaryHeading}</legend>
            <div className="field">
              <label htmlFor="tr-from">{s.from}</label>
              <select id="tr-from" value={source} onChange={(event) => setSource(event.target.value)} disabled={busy}>
                <option value="auto">{detected ? s.autoWith.replace('{language}', names[detected]) : s.auto}</option>
                {languageOptions(LANGUAGES)}
              </select>
            </div>
            {mode === 'translate' ? (
              <>
                <button
                  type="button"
                  className="text-btn"
                  disabled={busy || !from}
                  onClick={() => {
                    setSource(target);
                    setTarget(from);
                    if (output) {
                      setText(output);
                      setOutput('');
                    }
                  }}
                >
                  <TbArrowsExchange aria-hidden="true" /> {s.swap}
                </button>
                <div className="field">
                  <label htmlFor="tr-to">{s.to}</label>
                  <select id="tr-to" value={target} onChange={(event) => setTarget(event.target.value)} disabled={busy}>
                    {languageOptions(LANGUAGES)}
                  </select>
                </div>
              </>
            ) : (
              <>
                <RangeField label={s.length} hint={s.lengthHint} value={share} min={10} max={60} step={5} unit="%" onChange={setShare} />
                <div className="field">
                  <label htmlFor="tr-summary-to">{s.summaryTo}</label>
                  <select id="tr-summary-to" value={summaryTarget} onChange={(event) => setSummaryTarget(event.target.value)} disabled={busy}>
                    <option value="">{s.sameLanguage}</option>
                    {languageOptions(LANGUAGES)}
                  </select>
                </div>
              </>
            )}

            {steps?.length > 0 && (
              <p className="field-hint">
                {(steps[0].model === M2M ? s.routeM2m : viaEnglish ? s.routeEnglish : s.routeDirect).replace('{mb}', routeSize(steps))}
              </p>
            )}
            {sameLanguage && <p className="field-hint">{s.same}</p>}
            {!steps && <p className="field-hint">{s.tooBigForPhone}</p>}

            {busy ? (
              <div className="up-progress" role="status">
                <p className="field-hint">
                  <TbLoader2 className="spin" aria-hidden="true" /> {statusText}
                </p>
                {status.stage !== 'file' && (
                  <button type="button" className="social-btn" onClick={stop}>
                    <TbPlayerStop aria-hidden="true" /> {s.stop}
                  </button>
                )}
              </div>
            ) : (
              <button type="button" className="contact-btn" onClick={run} disabled={!text.trim() || tooLong || sameLanguage || !steps}>
                <TbLanguage aria-hidden="true" /> {mode === 'translate' ? s.runTranslate : s.runSummarize}
              </button>
            )}
            {status?.stage === 'error' && (
              <p className="form-status form-status--error" role="alert">
                {status.message}
              </p>
            )}
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="translator" how={s.how} faq={s.faq} />
    </section>
  );
}
