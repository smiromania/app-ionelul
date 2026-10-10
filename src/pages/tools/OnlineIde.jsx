import { useCallback, useEffect, useRef, useState } from 'react';
import { TbDownload, TbPlayerPlayFilled, TbPlayerStopFilled, TbRefresh, TbTrash } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { LANGUAGE, LANGUAGES } from '../../tools/ide/languages';

const TOOL = tools.find((tool) => tool.id === 'online-ide');
// An endless print loop must not take the tab down with it.
const MAX_OUTPUT = 200_000;

const stored = (key) => {
  try {
    return localStorage.getItem(`ide.${key}`);
  } catch {
    return null;
  }
};
const store = (key, value) => {
  try {
    localStorage.setItem(`ide.${key}`, value);
  } catch {
    // Private mode or storage off: the program just isn't remembered.
  }
};

/** Appends output, merging text of the same kind so long runs stay a handful of nodes. */
function append(chunks, event) {
  const last = chunks.at(-1);
  if (event.type !== 'table' && last?.type === event.type) return [...chunks.slice(0, -1), { ...last, text: last.text + event.text }];
  return [...chunks, event];
}

export default function OnlineIde() {
  const { locale, t } = useI18n();
  const s = t.ide;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [lang, setLang] = useState('python');
  const [code, setCode] = useState(LANGUAGE.python.sample);
  const [stdin, setStdin] = useState('');
  const [output, setOutput] = useState([]);
  const [truncated, setTruncated] = useState(false);
  const [status, setStatus] = useState(null);
  const [running, setRunning] = useState(false);
  const [ready, setReady] = useState(false);
  const host = useRef(null);
  const editor = useRef(null);
  const runner = useRef(null);
  const pending = useRef([]);
  const size = useRef(0);
  const frame = useRef(0);
  const codeRef = useRef(code);
  const runRef = useRef(null);

  const flush = useCallback(() => {
    frame.current = 0;
    const events = pending.current;
    pending.current = [];
    setOutput((chunks) => events.reduce(append, chunks));
  }, []);

  const onEvent = useCallback(
    (event) => {
      if (event.type === 'status') return setStatus((old) => ({ ...old, ...event }));
      if (event.type === 'done') {
        flush();
        setRunning(false);
        setStatus((old) => ({
          ...event,
          key: event.stopped ? 'stopped' : event.error ? 'failed' : old?.key === 'compileFailed' ? 'compileFailed' : event.exit ? 'exitCode' : 'finished',
          count: old?.count,
          seconds: old?.started ? ((performance.now() - old.started) / 1000).toFixed(2) : '0',
        }));
        return undefined;
      }
      if (event.type === 'truncated' || size.current >= MAX_OUTPUT) return setTruncated(true);
      const text = event.text?.slice(0, MAX_OUTPUT - size.current);
      size.current += text?.length ?? 0;
      pending.current.push(text === undefined ? event : { ...event, text });
      frame.current ||= requestAnimationFrame(flush);
      return undefined;
    },
    [flush],
  );

  // Editor and runner exist only in the browser; the prerender shows the program as text.
  useEffect(() => {
    const savedLang = stored('lang');
    const first = LANGUAGE[savedLang] ? savedLang : 'python';
    const firstCode = stored(`code.${first}`) ?? LANGUAGE[first].sample;
    let cancelled = false;
    Promise.all([import('../../tools/ide/editor'), import('../../tools/ide/run')]).then(([{ createEditor }, { createRunner }]) => {
      if (cancelled) return;
      setLang(first);
      setCode(firstCode);
      codeRef.current = firstCode;
      runner.current = createRunner(onEvent);
      editor.current = createEditor(host.current, {
        doc: firstCode,
        lang: first,
        label: s.editorLabel,
        onChange: (next) => {
          codeRef.current = next;
          setCode(next);
        },
        onRun: () => runRef.current(),
      });
      setReady(true);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame.current);
      editor.current?.destroy();
      runner.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready) store(`code.${lang}`, code);
  }, [ready, lang, code]);

  function run() {
    if (!runner.current) return;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    pending.current = [];
    size.current = 0;
    setOutput([]);
    setTruncated(false);
    setRunning(true);
    setStatus({ key: 'starting', started: performance.now() });
    runner.current.run({ lang, code: codeRef.current, stdin });
  }
  useEffect(() => {
    runRef.current = run;
  });

  function changeLanguage(next) {
    runner.current?.stop();
    const nextCode = stored(`code.${next}`) ?? LANGUAGE[next].sample;
    setLang(next);
    setCode(nextCode);
    codeRef.current = nextCode;
    store('lang', next);
    editor.current?.load(next, nextCode);
    setOutput([]);
    setStatus(null);
  }

  function reset() {
    const sample = LANGUAGE[lang].sample;
    editor.current?.load(lang, sample);
    setCode(sample);
    codeRef.current = sample;
  }

  function download() {
    const url = URL.createObjectURL(new Blob([codeRef.current], { type: 'text/plain' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: LANGUAGE[lang].file });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const statusText = status && {
    starting: s.status.starting,
    loadingPython: s.status.loadingPython,
    loadingPackages: s.status.loadingPackages,
    loadingCompiler: s.status.loadingCompiler.replace('{percent}', status.percent ?? 0),
    running: s.status.running,
    compileFailed: s.status.compileFailed,
    finished: s.status.finished.replace('{seconds}', status.seconds),
    exitCode: s.status.exitCode.replace('{code}', status.exit),
    stopped: s.status.stopped,
    failed: s.status.failed.replace('{error}', status.error),
  }[status.key];

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tab-section--full tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="ide">
        <div className="ide-toolbar">
          <div className="field ide-lang">
            <label htmlFor="ide-lang">{s.language}</label>
            <select id="ide-lang" value={lang} onChange={(event) => changeLanguage(event.target.value)}>
              {LANGUAGES.map((language) => (
                <option key={language.id} value={language.id}>
                  {language.label}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="contact-btn" onClick={run} disabled={!ready || running} title={s.runHint}>
            <TbPlayerPlayFilled aria-hidden="true" /> {s.run}
          </button>
          <button type="button" className="social-btn" onClick={() => runner.current?.stop()} disabled={!running}>
            <TbPlayerStopFilled aria-hidden="true" /> {s.stop}
          </button>
          <div className="ide-toolbar__end">
            <button type="button" className="text-btn" onClick={reset} disabled={!ready || code === LANGUAGE[lang].sample}>
              <TbRefresh aria-hidden="true" /> {s.reset}
            </button>
            <button type="button" className="text-btn" onClick={download} disabled={!ready}>
              <TbDownload aria-hidden="true" /> {s.download}
            </button>
          </div>
        </div>

        <div className="ide-grid">
          <div className="ide-editor">
            {!ready && <pre className="ide-fallback">{code}</pre>}
            <div ref={host} />
          </div>

          <div className="ide-side">
            <div className="field">
              <label htmlFor="ide-stdin">{s.input}</label>
              <textarea id="ide-stdin" className="ide-stdin" rows={4} value={stdin} onChange={(event) => setStdin(event.target.value)} placeholder={lang === 'sql' ? s.inputUnused : s.inputPlaceholder} disabled={lang === 'sql'} spellCheck={false} />
            </div>

            <div className="field">
              <div className="ide-output-head">
                <span id="ide-output-label">{s.output}</span>
                <button type="button" className="text-btn" onClick={() => setOutput([])} disabled={!output.length}>
                  <TbTrash aria-hidden="true" /> {s.clear}
                </button>
              </div>
              <div className="ide-output" role="log" aria-labelledby="ide-output-label">
                {output.length === 0 && <span className="ide-output__empty">{s.outputEmpty}</span>}
                {output.map((chunk, i) =>
                  chunk.type === 'table' ? (
                    <div className="ide-table-wrap" key={i}>
                      <table className="ide-table">
                        <thead>
                          <tr>
                            {chunk.columns.map((column, c) => (
                              <th key={c}>{column}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {chunk.rows.map((row, r) => (
                            <tr key={r}>
                              {row.map((value, c) => (
                                <td key={c}>{value === null ? 'NULL' : String(value)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <span key={i} className={chunk.type === 'err' ? 'ide-output__err' : undefined}>
                      {chunk.text}
                    </span>
                  ),
                )}
                {truncated && <span className="ide-output__err">{`\n${s.truncated}`}</span>}
              </div>
              <small className="field-hint" role="status">
                {statusText}
                {status?.count ? ` ${s.rowsChanged.replace('{n}', status.count)}` : ''}
              </small>
            </div>

            {(lang === 'c' || lang === 'cpp') && <p className="field-hint">{s.compilerNote}</p>}
            {lang === 'python' && <p className="field-hint">{s.pythonNote}</p>}
            {lang === 'typescript' && <p className="field-hint">{s.typescriptNote}</p>}
            <p className="field-hint">{s.privacy}</p>
          </div>
        </div>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
