import { useEffect, useMemo, useRef, useState } from 'react';
import { TbArrowsExchange, TbChevronLeft, TbChevronRight, TbDownload, TbFileDiff, TbFileText, TbTable } from 'react-icons/tb';
import AiJob from '../../components/tool/AiJob';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { LOCALE_INFO, intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';

const TOOL = tools.find((tool) => tool.id === 'pdf-compare');
const TYPES = ['changed', 'added', 'removed'];
/** Changes listed at once; the rest are still marked on the pages. */
const LIST_MAX = 500;

/** Shows the canvas `make` draws; `make` changes identity when it must be drawn again. */
function PageView({ make, label }) {
  const ref = useRef(null);
  useEffect(() => {
    let stale = false;
    make?.()
      .then((canvas) => {
        if (stale || !ref.current) return;
        canvas.className = 'pcmp-page';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', label);
        ref.current.replaceChildren(canvas);
      })
      .catch((error) => !stale && console.error(error));
    return () => {
      stale = true;
    };
  }, [make, label]);
  return <div ref={ref} className="pcmp-view" />;
}

export default function PdfCompare() {
  const { locale, t } = useI18n();
  const s = t.pdfCompare;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [files, setFiles] = useState([]); // [before, after]
  const [passwords, setPasswords] = useState(['', '']);
  const [locked, setLocked] = useState(null); // index of the file that needs a password
  const [options, setOptions] = useState({ ignoreCase: false, ignorePunctuation: false, ocr: true });
  const [read, setRead] = useState(null); // { a, b, wordsA, wordsB, scanned }
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState('side');
  const [pages, setPages] = useState([0, 0]);
  const [active, setActive] = useState(-1);
  const [filter, setFilter] = useState('');
  const [engine, setEngine] = useState(null);
  const [share, setShare] = useState(null);
  const abort = useRef(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(
    () => () => {
      read?.a.close();
      read?.b.close();
    },
    [read],
  );

  const { ignoreCase, ignorePunctuation } = options;
  const comparison = useMemo(() => {
    if (!read) return null;
    try {
      return engine.compareWords(read.wordsA, read.wordsB, { ignoreCase, ignorePunctuation });
    } catch (compareError) {
      console.error(compareError);
      return { failed: true, changes: [], similarity: 0 };
    }
  }, [read, engine, ignoreCase, ignorePunctuation]);
  const changes = comparison?.changes;

  function pick(list) {
    const found = list.filter((file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name));
    setError(found.length ? null : s.errors.type);
    if (found.length) setFiles((current) => [...current, ...found].slice(0, 2));
  }

  async function compare() {
    setError(null);
    setLocked(null);
    setRead(null);
    setJob({ stage: 'starting' });
    abort.current = new AbortController();
    const { signal } = abort.current;
    const opened = [];
    try {
      const module = await import('../../tools/pdf-compare/compare');
      setEngine(module);
      for (const [i, file] of files.entries()) {
        try {
          opened.push(await module.openDocument(file, passwords[i]));
        } catch (openError) {
          if (openError instanceof module.PasswordError) {
            setLocked(i);
            throw Object.assign(new Error('cancelled'), { cause: openError });
          }
          throw openError;
        }
      }
      const languages = options.ocr ? LOCALE_INFO[locale].ocr.join('+') : null;
      const texts = [];
      for (const [i, document_] of opened.entries())
        texts.push(await module.readWords(document_, { languages, signal, onProgress: (done) => setJob({ stage: 'working', share: (i + done) / 2 }) }));
      const [a, b] = opened;
      setRead({ a, b, wordsA: texts[0].words, wordsB: texts[1].words, scanned: texts[0].scanned.length + texts[1].scanned.length, ocr: options.ocr });
      setPages([0, 0]);
      setActive(-1);
      setFilter('');
    } catch (compareError) {
      for (const document_ of opened) document_.close();
      if (compareError.message !== 'cancelled') {
        console.error(compareError);
        setError(s.errors.failed);
      }
    } finally {
      setJob(null);
    }
  }

  const total = read ? Math.max(read.a.pages, read.b.pages) : 0;
  const makers = useMemo(() => {
    if (!read || !changes) return {};
    const page = (side, index) => (index < read[side].pages ? () => engine.drawPage(read[side], index, side, changes, { active }) : null);
    return {
      a: page('a', pages[0]),
      b: page('b', pages[1]),
      overlay: async () => {
        const { canvas, share: different } = await engine.overlayPages(read.a, read.b, pages[0]);
        setShare(different);
        return canvas;
      },
    };
  }, [read, changes, engine, pages, active]);

  function goTo(index) {
    const change = changes[index];
    setActive(index);
    setPages(view === 'side' ? [change.pageA, change.pageB] : [change.pageA, change.pageA]);
  }
  const turn = (page) => setPages([page, page]);

  async function save(make, name) {
    setError(null);
    setJob({ stage: 'working', share: 0 });
    try {
      saveBlob(await make(), name);
    } catch (saveError) {
      console.error(saveError);
      setError(t.aiJob.error);
    } finally {
      setJob(null);
    }
  }

  const number = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 });
  const percent = (value) => `${number.format(Math.floor(value * 1000) / 10)}%`;
  const listed = (changes ?? []).map((change, i) => ({ ...change, i })).filter((change) => !filter || change.type === filter);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page pcmp">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {files.length < 2 && (
        <FileDrop
          onFiles={pick}
          multiple
          accept="application/pdf,.pdf"
          title={files.length ? s.dropSecond : s.drop}
          hint={s.dropHint}
          formats="PDF"
          icon={TbFileText}
          error={error ?? undefined}
        />
      )}

      {files.length > 0 && (
        <div className="panel-group">
          <div className="pcmp-files">
            {files.map((file, i) => (
              <div key={i} className="field">
                <span className="field-label">{i ? s.after : s.before}</span>
                <strong>{file.name}</strong>
                {locked === i && (
                  <>
                    <label htmlFor={`pcmp-pass-${i}`}>{s.password}</label>
                    <input id={`pcmp-pass-${i}`} type="password" autoComplete="off" value={passwords[i]} onChange={(e) => setPasswords((list) => list.map((value, k) => (k === i ? e.target.value : value)))} />
                  </>
                )}
              </div>
            ))}
          </div>
          {['ignoreCase', 'ignorePunctuation', 'ocr'].map((key) => (
            <label key={key} className="check-field">
              <input type="checkbox" checked={options[key]} disabled={Boolean(job)} onChange={(e) => setOptions({ ...options, [key]: e.target.checked })} />
              {s.options[key]}
            </label>
          ))}
          {job ? (
            <AiJob job={job} onCancel={() => abort.current?.abort()} />
          ) : (
            <div className="tool-actions">
              <button type="button" className="contact-btn" onClick={compare} disabled={files.length < 2}>
                <TbFileDiff aria-hidden="true" /> {s.run}
              </button>
              <button
                type="button"
                className="social-btn"
                disabled={files.length < 2}
                onClick={() => {
                  setFiles(([a, b]) => [b, a]);
                  setPasswords(([a, b]) => [b, a]);
                  setLocked(null);
                  setRead(null);
                }}
              >
                <TbArrowsExchange aria-hidden="true" /> {s.swap}
              </button>
              <button
                type="button"
                className="social-btn"
                onClick={() => {
                  setFiles([]);
                  setPasswords(['', '']);
                  setLocked(null);
                  setRead(null);
                  setError(null);
                }}
              >
                {s.other}
              </button>
            </div>
          )}
          {locked != null && !job && (
            <p className="form-status form-status--error" role="alert">
              {s.errors.password}
            </p>
          )}
          {error && files.length === 2 && (
            <p className="form-status form-status--error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      {read && comparison && (
        <>
          <div className="panel-group" role="status">
            <h2 className="panel-group__title">{comparison.failed ? s.errors.tooDifferent : changes.length ? s.found.replace('{n}', number.format(changes.length)) : s.same}</h2>
            {!comparison.failed && <p className="field-hint">{s.similarity.replace('{pct}', percent(comparison.similarity))}</p>}
            {read.scanned > 0 && <p className="field-hint">{(read.ocr ? s.scannedRead : s.scannedSkipped).replace('{n}', read.scanned)}</p>}
          </div>

          <div className="bgr-workspace">
            <div className="pdf-main">
              <div className="pcmp-bar">
                <div className="segmented scan-modes">
                  {['side', 'overlay'].map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={view === key ? 'active' : ''}
                      aria-pressed={view === key}
                      onClick={() => {
                        setView(key);
                        if (key === 'overlay') turn(pages[0]);
                      }}
                    >
                      {s.views[key]}
                    </button>
                  ))}
                </div>
                <div className="tool-actions">
                  <button type="button" className="icon-btn" aria-label={s.previous} disabled={pages[0] === 0} onClick={() => turn(pages[0] - 1)}>
                    <TbChevronLeft aria-hidden="true" />
                  </button>
                  <span>{s.page.replace('{n}', pages[0] + 1).replace('{total}', total)}</span>
                  <button type="button" className="icon-btn" aria-label={s.next} disabled={pages[0] >= total - 1} onClick={() => turn(pages[0] + 1)}>
                    <TbChevronRight aria-hidden="true" />
                  </button>
                </div>
              </div>
              {view === 'side' ? (
                <div className="pcmp-pages">
                  {['a', 'b'].map((side, i) => (
                    <div key={side}>
                      <p className="field-label">{i ? s.after : s.before}</p>
                      {makers[side] ? <PageView make={makers[side]} label={`${i ? s.after : s.before}, ${pages[i] + 1}`} /> : <p className="field-hint">{s.noPage}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <p className="field-hint">
                    {s.overlayHint} {share != null && s.pixels.replace('{pct}', percent(share))}
                  </p>
                  <PageView make={makers.overlay} label={s.views.overlay} />
                </>
              )}
            </div>

            <aside className="bgr-panel">
              <fieldset className="panel-group">
                <legend>{s.changes}</legend>
                <div className="cc-buttons">
                  {['', ...TYPES].map((key) => (
                    <button key={key} type="button" className={`cc-btn${filter === key ? ' active' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                      {key ? s.types[key] : s.all} ({changes.filter((change) => !key || change.type === key).length})
                    </button>
                  ))}
                </div>
                <ol className="pcmp-list">
                  {listed.slice(0, LIST_MAX).map((change) => (
                    <li key={change.i}>
                      <button type="button" className={active === change.i ? 'active' : ''} aria-pressed={active === change.i} onClick={() => goTo(change.i)}>
                        <small>
                          {s.types[change.type]} · {s.page.replace('{n}', (change.type === 'added' ? change.pageB : change.pageA) + 1).replace('{total}', total)}
                        </small>
                        {change.before && <del className="diff-del">{change.before.slice(0, 200)}</del>} {change.after && <ins className="diff-ins">{change.after.slice(0, 200)}</ins>}
                      </button>
                    </li>
                  ))}
                </ol>
              </fieldset>
              <fieldset className="panel-group" disabled={Boolean(job)}>
                <legend>{s.save}</legend>
                <div className="tool-actions">
                  <button type="button" className="contact-btn" onClick={() => save(() => engine.buildReport(read.a, read.b, changes, { onProgress: (done) => setJob({ stage: 'working', share: done }) }), 'comparison.pdf')}>
                    <TbDownload aria-hidden="true" /> {s.report}
                  </button>
                  <button
                    type="button"
                    className="social-btn"
                    disabled={!changes.length}
                    onClick={() => save(async () => new Blob([engine.changesCsv(changes, { types: s.types, columns: s.columns })], { type: 'text/csv' }), 'changes.csv')}
                  >
                    <TbTable aria-hidden="true" /> {s.csv}
                  </button>
                </div>
              </fieldset>
            </aside>
          </div>
        </>
      )}
      <p className="field-hint">{s.privacy}</p>

      <ToolFooter tool={TOOL} credits="pdfCompare" how={s.how} faq={s.faq} />
    </section>
  );
}
