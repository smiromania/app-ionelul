import { useEffect, useMemo, useRef, useState } from 'react';
import { TbClipboardCopy, TbDownload, TbFileTextShield, TbPlus, TbRefresh, TbSparkles, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { OFF_BY_DEFAULT, TYPES, applyToText, detect, groupSpans, replacer } from '../../tools/anonymize/detect';
import { ACCEPT, fromText, kindOf } from '../../tools/anonymize/documents';
import { copyText, saveBlob, saveText } from '../../tools/files';

const TOOL = tools.find((tool) => tool.id === 'document-anonymizer');
const MAX_MB = 100;
const STYLES = ['label', 'initials', 'mask'];
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

/** The text cut into plain runs and found spans, for the review. */
function pieces(text, spans) {
  const out = [];
  let at = 0;
  for (const span of spans) {
    if (span.start > at) out.push({ text: text.slice(at, span.start) });
    out.push({ text: text.slice(span.start, span.end), span });
    at = span.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const csvCell = (value) => (/[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export default function DocumentAnonymizer() {
  const { locale, t } = useI18n();
  const s = t.anonymizer;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [doc, setDoc] = useState(null);
  const [pasted, setPasted] = useState('');
  const [reading, setReading] = useState(null); // { stage, done, total }
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(null); // a file waiting for its password
  const [password, setPassword] = useState('');

  const [types, setTypes] = useState(() => new Set(TYPES.filter((type) => !OFF_BY_DEFAULT.includes(type))));
  const [style, setStyle] = useState('label');
  const [skippedKeys, setSkippedKeys] = useState(() => new Set());
  const [skippedAt, setSkippedAt] = useState(() => new Set()); // span starts
  const [terms, setTerms] = useState([]);
  const [term, setTerm] = useState('');
  const [selection, setSelection] = useState('');
  const [view, setView] = useState('marked');
  const [ai, setAi] = useState({ status: 'idle' }); // idle | downloading | running | done | error
  const [modelEntities, setModelEntities] = useState([]);
  const [exporting, setExporting] = useState(false);
  useJobActivity(reading !== null || exporting || ai.status === 'downloading' || ai.status === 'running');
  const [notice, setNotice] = useState(null);
  const finder = useRef(null);

  useEffect(() => () => finder.current?.terminate(), []);

  const spans = useMemo(() => (doc ? detect(doc.text, { modelEntities, terms }) : []), [doc, modelEntities, terms]);
  const active = useMemo(
    () => spans.filter((span) => (types.has(span.type) || span.type === 'custom') && !skippedKeys.has(span.key) && !skippedAt.has(span.start)),
    [spans, types, skippedKeys, skippedAt],
  );
  const groups = useMemo(() => groupSpans(active), [active]);
  const allGroups = useMemo(() => groupSpans(spans.filter((span) => types.has(span.type) || span.type === 'custom')), [spans, types]);
  const replace = useMemo(() => replacer(groups, style, s.labels), [groups, style, s.labels]);
  const counts = useMemo(() => {
    const out = {};
    for (const span of spans) out[span.type] = (out[span.type] ?? 0) + 1;
    return out;
  }, [spans]);
  const activeSet = useMemo(() => new Set(active), [active]);

  function reset() {
    finder.current?.terminate();
    finder.current = null;
    setDoc(null);
    setError(null);
    setPending(null);
    setPassword('');
    setSkippedKeys(new Set());
    setSkippedAt(new Set());
    setTerms([]);
    setModelEntities([]);
    setAi({ status: 'idle' });
    setView('marked');
    setNotice(null);
  }

  async function runAi(text = doc?.text) {
    if (!text) return;
    setAi({ status: 'downloading', pct: 0 });
    try {
      if (!finder.current) {
        const { createFinder } = await import('../../tools/anonymize/client');
        finder.current = createFinder({
          onDownload: ({ loaded, total }) => setAi({ status: 'downloading', pct: Math.round((loaded / total) * 100) }),
          onProgress: ({ done, total }) => setAi({ status: 'running', done, total }),
        });
      }
      const entities = await finder.current.find(text);
      setModelEntities(entities);
      setAi({ status: 'done' });
    } catch (failure) {
      console.error(failure);
      setAi({ status: 'error' });
    }
  }

  async function open(source, pass) {
    setError(null);
    setPending(null);
    setReading({ stage: 'read', done: 0, total: 1 });
    try {
      const { readDocument } = await import('../../tools/anonymize/documents');
      const { PasswordError } = await import('../../tools/pdf/render');
      let read;
      try {
        read = await readDocument(source, { password: pass, locale, onProgress: setReading });
      } catch (failure) {
        if (failure instanceof PasswordError) {
          setPending(source);
          if (failure.incorrect) setError(s.wrongPassword);
          return;
        }
        throw failure;
      }
      if (!read.text.trim()) {
        setError(s.noText);
        return;
      }
      start(read);
    } catch (failure) {
      console.error(failure);
      setError(s.error);
    } finally {
      setReading(null);
    }
  }

  async function start(read) {
    setDoc(read);
    const { isModelCached } = await import('../../tools/anonymize/client');
    // Already downloaded once: no reason to ask again.
    if (await isModelCached()) runAi(read.text);
  }

  function load([picked]) {
    if (!picked) return;
    if (picked.size > MAX_MB * 1024 * 1024) {
      setError(fill(s.tooLarge, { max: MAX_MB }));
      return;
    }
    if (!kindOf(picked)) {
      setError(s.unsupported);
      return;
    }
    open(picked);
  }

  function toggleSpan(span) {
    const isOn = activeSet.has(span);
    if (isOn) setSkippedAt((old) => new Set(old).add(span.start));
    // A kind that is switched off (companies, places): hide just this one, everywhere.
    else if (!types.has(span.type)) addTerm(span.text);
    else {
      // Turning one back on: undo whatever switched it off.
      setSkippedAt((old) => {
        const next = new Set(old);
        next.delete(span.start);
        return next;
      });
      setSkippedKeys((old) => {
        const next = new Set(old);
        next.delete(span.key);
        return next;
      });
    }
  }

  function toggleGroup(key, on) {
    setSkippedKeys((old) => {
      const next = new Set(old);
      if (on) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function addTerm(value) {
    const clean = value.trim();
    if (clean.length < 2 || terms.includes(clean)) return;
    setTerms((old) => [...old, clean]);
    setTerm('');
    setSelection('');
  }

  function onReviewMouseUp() {
    const picked = window.getSelection()?.toString().trim() ?? '';
    setSelection(picked.length >= 2 && picked.length <= 120 && !picked.includes('\n') ? picked : '');
  }

  async function download() {
    setExporting(true);
    setNotice(null);
    try {
      const { writeDocument } = await import('../../tools/anonymize/documents');
      const { blob, name } = await writeDocument(doc, active, replace, { labels: style !== 'mask' });
      saveBlob(blob, name);
    } catch (failure) {
      console.error(failure);
      setNotice({ error: s.exportError });
    } finally {
      setExporting(false);
    }
  }

  const resultText = useMemo(() => (doc ? applyToText(doc.text, active, replace) : ''), [doc, active, replace]);

  function downloadKey() {
    const rows = [[s.keyColumns.replacement, s.keyColumns.original, s.keyColumns.type, s.keyColumns.count]];
    for (const group of groups) {
      const sample = active.find((span) => span.key === group.key);
      rows.push([replace(sample), [...group.variants].join(' | '), s.types[group.type], String(group.count)]);
    }
    saveText(`\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\n')}`, `${doc.name.replace(/\.[^.]+$/, '') || 'document'}-key.csv`, 'text/csv');
  }

  const busy = reading !== null;
  const outputLabel = doc ? s.downloadAs[doc.kind] : '';

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!doc ? (
        <div className="anon-start">
          <FileDrop
            onFiles={load}
            accept={ACCEPT}
            title={s.drop}
            hint={t.tool.drop.hint}
            formats={s.formats}
            icon={TbFileTextShield}
            busyLabel={
              busy
                ? reading.stage === 'ocr'
                  ? fill(s.ocrProgress, { done: Math.min(reading.total, Math.floor(reading.done) + 1), total: reading.total })
                  : s.reading
                : undefined
            }
            error={pending ? undefined : (error ?? undefined)}
          />
          {pending && (
            <form
              className="panel-group"
              onSubmit={(event) => {
                event.preventDefault();
                open(pending, password);
              }}
            >
              <div className="field">
                <label htmlFor="anon-pass">{s.passwordLabel}</label>
                <input id="anon-pass" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" />
              </div>
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className="contact-btn">
                {s.unlock}
              </button>
            </form>
          )}
          <div className="field anon-paste">
            <label htmlFor="anon-paste">{s.pasteLabel}</label>
            <textarea id="anon-paste" rows={6} value={pasted} placeholder={s.pastePlaceholder} onChange={(event) => setPasted(event.target.value)} />
            <div className="tool-actions">
              <button type="button" className="contact-btn" disabled={!pasted.trim() || busy} onClick={() => start(fromText(pasted, 'text.txt'))}>
                <TbFileTextShield aria-hidden="true" /> {s.analyze}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            <div className="anon-toolbar">
              <div className="segmented anon-views" role="radiogroup" aria-label={s.viewLabel}>
                {['marked', 'result'].map((id) => (
                  <label key={id} className={view === id ? 'active' : ''}>
                    <input type="radio" name="anon-view" className="visually-hidden" checked={view === id} onChange={() => setView(id)} />
                    {s.views[id]}
                  </label>
                ))}
              </div>
              <p className="field-hint" role="status">
                {fill(s.summary, { n: active.length, groups: groups.length })}
              </p>
            </div>
            {selection && view === 'marked' && (
              <div className="anon-selection">
                <span>
                  {s.selected} <strong>{selection}</strong>
                </span>
                <button type="button" className="social-btn" onMouseDown={(event) => event.preventDefault()} onClick={() => addTerm(selection)}>
                  <TbPlus aria-hidden="true" /> {s.hideEverywhere}
                </button>
              </div>
            )}
            {view === 'marked' ? (
              <div className="anon-review" onMouseUp={onReviewMouseUp} onKeyUp={onReviewMouseUp}>
                {pieces(doc.text, spans).map((piece, i) =>
                  piece.span ? (
                    <button
                      key={i}
                      type="button"
                      className={`anon-mark anon-mark--${piece.span.type}${activeSet.has(piece.span) ? '' : ' anon-mark--off'}`}
                      title={`${s.types[piece.span.type]} · ${activeSet.has(piece.span) ? s.clickToKeep : s.clickToHide}`}
                      aria-pressed={activeSet.has(piece.span)}
                      onClick={() => toggleSpan(piece.span)}
                    >
                      {piece.text}
                    </button>
                  ) : (
                    <span key={i}>{piece.text}</span>
                  ),
                )}
              </div>
            ) : (
              <div className="anon-review anon-review--result">{resultText}</div>
            )}
            <p className="field-hint">{view === 'marked' ? s.reviewHint : s.resultHint}</p>
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.findHeading}</legend>
              <p className="field-hint">
                {doc.name !== 'text.txt' && <>{doc.name} · </>}
                {doc.ocr ? s.readWithOcr : s.readAsText}
              </p>
              <div className="anon-types">
                {TYPES.filter((type) => type !== 'custom').map((type) => (
                  <label key={type} className="check-field">
                    <input
                      type="checkbox"
                      checked={types.has(type)}
                      onChange={(event) =>
                        setTypes((old) => {
                          const next = new Set(old);
                          if (event.target.checked) next.add(type);
                          else next.delete(type);
                          return next;
                        })
                      }
                    />
                    <span className={`anon-dot anon-dot--${type}`} aria-hidden="true" />
                    {s.types[type]}
                    <span className="anon-count">{counts[type] ?? 0}</span>
                  </label>
                ))}
              </div>
              <div className="anon-ai">
                {ai.status === 'idle' && (
                  <>
                    <p className="field-hint">{s.aiIntro}</p>
                    <button type="button" className="social-btn" onClick={() => runAi()}>
                      <TbSparkles aria-hidden="true" /> {s.aiRun}
                    </button>
                  </>
                )}
                {ai.status === 'downloading' && (
                  <p className="field-hint" role="status">
                    {fill(s.aiDownloading, { pct: ai.pct ?? 0 })}
                  </p>
                )}
                {ai.status === 'running' && (
                  <p className="field-hint" role="status">
                    {fill(s.aiRunning, { done: ai.done, total: ai.total })}
                  </p>
                )}
                {ai.status === 'done' && <p className="field-hint">{fill(s.aiDone, { n: modelEntities.length })}</p>}
                {ai.status === 'error' && (
                  <>
                    <p className="form-status form-status--error" role="alert">
                      {s.aiError}
                    </p>
                    <button type="button" className="social-btn" onClick={() => runAi()}>
                      <TbRefresh aria-hidden="true" /> {s.aiRetry}
                    </button>
                  </>
                )}
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.addHeading}</legend>
              <form
                className="anon-term"
                onSubmit={(event) => {
                  event.preventDefault();
                  addTerm(term);
                }}
              >
                <label htmlFor="anon-term" className="visually-hidden">
                  {s.addLabel}
                </label>
                <input id="anon-term" type="text" value={term} placeholder={s.addPlaceholder} onChange={(event) => setTerm(event.target.value)} />
                <button type="submit" className="icon-btn" title={s.add} disabled={term.trim().length < 2}>
                  <TbPlus aria-hidden="true" />
                  <span className="visually-hidden">{s.add}</span>
                </button>
              </form>
              {terms.length > 0 && (
                <ul className="anon-terms">
                  {terms.map((item) => (
                    <li key={item}>
                      <span>{item}</span>
                      <button type="button" className="icon-btn" title={s.remove} onClick={() => setTerms((old) => old.filter((x) => x !== item))}>
                        <TbX aria-hidden="true" />
                        <span className="visually-hidden">{s.remove}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="field-hint">{s.addHint}</p>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.replaceHeading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.replaceHeading}>
                {STYLES.map((id) => (
                  <label key={id} className={style === id ? 'active' : ''}>
                    <input type="radio" name="anon-style" className="visually-hidden" checked={style === id} onChange={() => setStyle(id)} />
                    {s.styles[id]}
                  </label>
                ))}
              </div>
              <p className="field-hint">{s.styleHints[style]}</p>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={exporting}>
                  <TbDownload aria-hidden="true" /> {exporting ? s.exporting : outputLabel}
                </button>
              </div>
              {notice?.error && (
                <p className="form-status form-status--error" role="alert">
                  {notice.error}
                </p>
              )}
              {notice?.ok && (
                <p className="form-status" role="status">
                  {notice.ok}
                </p>
              )}
              <button
                type="button"
                className="social-btn"
                onClick={async () => setNotice((await copyText(resultText)) ? { ok: t.textCommon.copied } : { error: t.textCommon.copyFailed })}
              >
                <TbClipboardCopy aria-hidden="true" /> {s.copyText}
              </button>
              {style === 'label' && groups.length > 0 && (
                <button type="button" className="social-btn" onClick={downloadKey}>
                  <TbDownload aria-hidden="true" /> {s.downloadKey}
                </button>
              )}
              {doc.kind !== 'text' && doc.kind !== 'docx' && <p className="field-hint">{s.boxesNote}</p>}
              <button type="button" className="text-btn" onClick={reset}>
                <TbRefresh aria-hidden="true" /> {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>

            {allGroups.length > 0 && (
              <details className="panel-group anon-found">
                <summary>{fill(s.foundHeading, { n: allGroups.length })}</summary>
                <ul>
                  {allGroups.map((group) => {
                    const on = !skippedKeys.has(group.key);
                    return (
                      <li key={group.key}>
                        <label className="check-field">
                          <input type="checkbox" checked={on} onChange={(event) => toggleGroup(group.key, event.target.checked)} />
                          <span className={`anon-dot anon-dot--${group.type}`} aria-hidden="true" />
                          <span className="anon-found__text">{group.text}</span>
                          <span className="anon-count">×{group.count}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="anonymizer" how={s.how} faq={s.faq} />
    </section>
  );
}
