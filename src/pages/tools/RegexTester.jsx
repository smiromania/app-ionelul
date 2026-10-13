import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import TextEditor from '../../components/tool/TextEditor';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { CHEAT, FLAGS, PRESETS } from '../../tools/regex/presets';

const TOOL = tools.find((tool) => tool.id === 'regex-tester');
const TIMEOUT = 1500;
const EMPTY = { matches: [], truncated: false, replaced: null, error: null, busy: false };

/** Splits `text` into plain and matched parts for highlighting. */
function segments(text, matches) {
  const out = [];
  let at = 0;
  matches.forEach((match, i) => {
    if (match.index < at) return;
    if (match.index > at) out.push({ text: text.slice(at, match.index) });
    if (match.text) out.push({ text: match.text, mark: i % 2 });
    at = match.index + match.text.length;
  });
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

export default function RegexTester() {
  const { locale, t } = useI18n();
  const s = t.regex;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  // The regex generator links here as ?pattern=…&flags=…&text=… to test what it made.
  const [searchParams] = useSearchParams();
  const [pattern, setPattern] = useState(() => searchParams.get('pattern') ?? String.raw`(\w+)@(\w+)\.com`);
  const [flags, setFlags] = useState(() => (searchParams.has('pattern') ? FLAGS.filter((flag) => (searchParams.get('flags') ?? 'g').includes(flag)).join('') : 'gi'));
  const [text, setText] = useState(() => searchParams.get('text') ?? 'ana@example.com, ion@test.com');
  const [replacement, setReplacement] = useState('');
  const [replaceOn, setReplaceOn] = useState(false);
  const [state, setState] = useState(EMPTY);
  const worker = useRef(null);
  const job = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  useEffect(() => {
    if (!pattern) return undefined;
    const id = ++job.current;
    let timer;
    const start = setTimeout(() => {
      worker.current ??= new Worker(new URL('../../tools/regex/worker.js', import.meta.url), { type: 'module' });
      const active = worker.current;
      const finish = (data) => {
        clearTimeout(timer);
        if (data.id === id) setState({ matches: data.matches ?? [], truncated: Boolean(data.truncated), replaced: data.replaced ?? null, error: data.error ?? null, busy: false });
      };
      active.onmessage = ({ data }) => finish(data);
      timer = setTimeout(() => {
        active.terminate();
        worker.current = null;
        setState({ matches: [], truncated: false, replaced: null, error: 'timeout', busy: false });
      }, TIMEOUT);
      setState((old) => ({ ...old, busy: true }));
      active.postMessage({ id, pattern, flags, text, replacement: replaceOn ? replacement : null });
    }, 120);
    return () => {
      clearTimeout(start);
      clearTimeout(timer);
    };
  }, [pattern, flags, text, replacement, replaceOn]);

  const view = pattern ? state : EMPTY;
  const parts = useMemo(() => segments(text, view.matches), [text, view.matches]);
  const toggleFlag = (flag) => setFlags((old) => (old.includes(flag) ? old.replace(flag, '') : FLAGS.filter((f) => old.includes(f) || f === flag).join('')));
  const message = view.error === 'timeout' ? s.timeout : view.error;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="field">
            <label htmlFor="rx-pattern">{s.pattern}</label>
            <input
              id="rx-pattern"
              className="rx-pattern"
              value={pattern}
              onChange={(event) => setPattern(event.target.value)}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              placeholder={s.patternPlaceholder}
            />
            {message && (
              <small className="field-hint rx-error" role="alert">
                {message}
              </small>
            )}
          </div>

          <div className="rx-flags" role="group" aria-label={s.flagsLabel}>
            {FLAGS.map((flag) => (
              <button key={flag} type="button" className={`cc-btn${flags.includes(flag) ? ' active' : ''}`} aria-pressed={flags.includes(flag)} title={s.flags[flag]} onClick={() => toggleFlag(flag)}>
                <code>{flag}</code> <span>{s.flags[flag]}</span>
              </button>
            ))}
          </div>

          <TextEditor id="rx-text" label={s.text} value={text} onChange={setText} rows={8} placeholder={s.textPlaceholder} />

          <div className="field">
            <span className="rx-title">{s.highlighted}</span>
            <pre className="rx-highlight" aria-live="polite">
              {parts.length ? parts.map((part, i) => <Fragment key={i}>{part.mark === undefined ? part.text : <mark className={`rx-mark rx-mark--${part.mark}`}>{part.text}</mark>}</Fragment>) : s.noText}
            </pre>
            <small className="field-hint" role="status">
              {pattern && !message ? (view.matches.length ? s.matchCount.replace('{n}', view.matches.length) + (view.truncated ? ` ${s.truncated}` : '') : s.noMatches) : ''}
            </small>
          </div>

          <label className="check-field">
            <input type="checkbox" checked={replaceOn} onChange={(event) => setReplaceOn(event.target.checked)} />
            {s.replaceToggle}
          </label>
          {replaceOn && (
            <>
              <div className="field">
                <label htmlFor="rx-replacement">{s.replacement}</label>
                <input id="rx-replacement" className="rx-pattern" value={replacement} onChange={(event) => setReplacement(event.target.value)} spellCheck={false} autoComplete="off" />
              </div>
              <TextEditor id="rx-replaced" label={s.replaced} value={view.replaced ?? ''} onChange={() => {}} rows={5} readOnly />
            </>
          )}

          {view.matches.length > 0 && (
            <div className="field">
              <span className="rx-title">{s.details}</span>
              <ul className="rx-matches">
                {view.matches.slice(0, 100).map((match, i) => (
                  <li key={`${match.index}-${i}`}>
                    <strong>
                      #{i + 1} · {s.at.replace('{n}', match.index)}
                    </strong>
                    <code>{match.text || s.empty}</code>
                    {match.groups.length > 0 && (
                      <ol className="rx-groups" start={1}>
                        {match.groups.map((group, g) => (
                          <li key={g}>
                            <span>{s.group.replace('{n}', g + 1)}</span> <code>{group ?? s.unmatched}</code>
                          </li>
                        ))}
                      </ol>
                    )}
                    {match.named && (
                      <ul className="rx-groups">
                        {Object.entries(match.named).map(([name, value]) => (
                          <li key={name}>
                            <span>{name}</span> <code>{value ?? s.unmatched}</code>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
              {view.matches.length > 100 && <small className="field-hint">{s.firstShown.replace('{n}', 100)}</small>}
            </div>
          )}
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <h2 className="panel-group__title">{s.presetsTitle}</h2>
            <div className="cc-buttons cc-buttons--wide">
              {Object.entries(PRESETS).map(([id, preset]) => (
                <button
                  key={id}
                  type="button"
                  className="cc-btn"
                  onClick={() => {
                    setPattern(preset.pattern);
                    setFlags(preset.flags);
                  }}
                >
                  {s.presets[id]}
                </button>
              ))}
            </div>
          </div>
          <div className="panel-group">
            <h2 className="panel-group__title">{s.cheatTitle}</h2>
            <dl className="rx-cheat">
              {CHEAT.map(([token, key]) => (
                <Fragment key={key}>
                  <dt>
                    <code>{token}</code>
                  </dt>
                  <dd>{s.cheat[key]}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
