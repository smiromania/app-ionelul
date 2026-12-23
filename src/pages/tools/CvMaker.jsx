import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { TbClipboardCopy, TbDownload, TbFileText, TbPlayerPlay, TbPlus, TbRefresh, TbTrash } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveBlob, saveText } from '../../tools/files';
import { ACCENTS, TEMPLATES, cvToLatex } from '../../tools/cv/latex';

const TOOL = tools.find((tool) => tool.id === 'cv-maker');
const STORAGE_KEY = 'cv-maker.v1';
const DOWNLOAD_MB = 21;
const uid = () => Math.random().toString(36).slice(2);

const LISTS = {
  experience: { fields: ['role', 'org', 'location', 'start', 'end', 'details'], text: 'details' },
  education: { fields: ['degree', 'school', 'location', 'start', 'end', 'details'], text: 'details' },
  skills: { fields: ['label', 'items'] },
  languages: { fields: ['language', 'level'] },
  projects: { fields: ['project', 'tech', 'link', 'details'], text: 'details' },
  awards: { fields: ['award', 'issuer', 'date', 'details'], text: 'details' },
};
const newEntry = (list, id = uid()) => ({ id, ...Object.fromEntries(LISTS[list].fields.map((key) => [key, ''])) });
const PERSONAL = ['name', 'headline', 'email', 'phone', 'location', 'website', 'linkedin', 'github'];

const emptyCv = () => ({
  template: 'classic',
  accent: ACCENTS[0],
  ...Object.fromEntries(PERSONAL.map((key) => [key, ''])),
  summary: '',
  // Fixed ids for the first entries, so the prerendered HTML matches hydration.
  ...Object.fromEntries(Object.keys(LISTS).map((list) => [list, [newEntry(list, `${list}-0`)]])),
});

/** Saved only when "Remember" is ticked. Read once per visit; empty on the server so hydration matches. */
let cachedSaved;
function readSaved() {
  if (cachedSaved === undefined) {
    try {
      cachedSaved = localStorage.getItem(STORAGE_KEY);
    } catch {
      cachedSaved = null;
    }
  }
  return cachedSaved;
}
const subscribe = () => () => {};

function restore(saved) {
  try {
    const parsed = JSON.parse(saved);
    const cv = emptyCv();
    for (const key of ['template', 'accent', 'summary', ...PERSONAL]) if (typeof parsed[key] === 'string') cv[key] = parsed[key];
    for (const list of Object.keys(LISTS)) {
      if (Array.isArray(parsed[list]) && parsed[list].length) cv[list] = parsed[list].map((item) => ({ ...newEntry(list), ...item, id: uid() }));
    }
    return cv;
  } catch {
    return null;
  }
}

export default function CvMaker() {
  const saved = useSyncExternalStore(subscribe, readSaved, () => null);
  useEffect(
    () => () => {
      cachedSaved = undefined;
    },
    [],
  );
  return <CvForm key={saved === null ? 'fresh' : 'saved'} saved={saved} />;
}

function EntryList({ list, items, onChange, s }) {
  const { fields, text } = LISTS[list];
  const update = (id, patch) => onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const input = (item, key) => {
    const id = `cv-${list}-${key}-${item.id}`;
    return (
      <div className="field" key={key}>
        <label htmlFor={id}>{s.fields[key]}</label>
        {key === text ? (
          <textarea id={id} rows={3} value={item[key]} placeholder={s.placeholders[key]} onChange={(e) => update(item.id, { [key]: e.target.value })} />
        ) : (
          <input id={id} value={item[key]} placeholder={s.placeholders[key]} onChange={(e) => update(item.id, { [key]: e.target.value })} autoComplete="off" />
        )}
      </div>
    );
  };
  const row = fields.filter((key) => key !== text);
  return (
    <fieldset className="panel-group">
      <legend>{s.sections[list]}</legend>
      {items.map((item, i) => (
        <div key={item.id} className="inv-item resume-entry" data-testid={`cv-${list}-entry`}>
          <div className="resume-entry__head">
            <strong>
              {s.sections[list]} {i + 1}
            </strong>
            <button type="button" className="icon-btn" onClick={() => onChange(items.filter((other) => other.id !== item.id))} disabled={items.length === 1} title={s.remove}>
              <TbTrash aria-hidden="true" />
              <span className="visually-hidden">
                {s.remove} {i + 1}
              </span>
            </button>
          </div>
          <div className="resume-grid">{row.map((key) => input(item, key))}</div>
          {text && input(item, text)}
        </div>
      ))}
      <button type="button" className="social-btn" onClick={() => onChange([...items, newEntry(list)])}>
        <TbPlus aria-hidden="true" /> {s.add[list]}
      </button>
    </fieldset>
  );
}

function CvForm({ saved }) {
  const { locale, t } = useI18n();
  const s = t.cvMaker;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [cv, setCv] = useState(() => (saved && restore(saved)) || emptyCv());
  const [remember, setRemember] = useState(Boolean(saved));
  const [tab, setTab] = useState('form');
  // Hand edits to the LaTeX; null while it follows the form.
  const [custom, setCustom] = useState(null);
  const [engine, setEngine] = useState({ stage: 'idle', progress: 0 });
  useJobActivity(engine.stage === 'loading' || engine.stage === 'compiling');
  const [result, setResult] = useState(null); // { pdf, pages: [dataUrl] }
  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState(null);

  const generated = useMemo(() => cvToLatex(cv, s.tex), [cv, s.tex]);
  const source = custom ?? generated;
  const latest = useRef(source);
  useEffect(() => {
    latest.current = source;
  }, [source]);
  const running = useRef(false);
  const queued = useRef(false);

  const set = (key) => (value) => setCv((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    // This form is about to be replaced by one holding the saved CV; don't erase it.
    if (saved !== readSaved()) return;
    try {
      if (remember) localStorage.setItem(STORAGE_KEY, JSON.stringify(cv));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage can be blocked; nothing else depends on it.
    }
  }, [cv, remember, saved]);

  async function compile() {
    if (running.current) {
      queued.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        queued.current = false;
        const text = latest.current;
        setEngine((current) => ({ ...current, stage: current.stage === 'ready' || current.stage === 'failed' ? 'compiling' : 'loading' }));
        const { compileLatex } = await import('../../tools/cv/engine');
        const out = await compileLatex(text, (progress) => setEngine({ stage: 'loading', progress }));
        if (out.ok) {
          const { openPdf, closePdf, renderPage } = await import('../../tools/pdf/render');
          const doc = await openPdf(out.pdf);
          const pages = [];
          for (let i = 0; i < doc.numPages; i++) pages.push((await renderPage(doc, i, { maxSize: 1100 })).toDataURL('image/png'));
          closePdf(doc);
          setResult({ pdf: out.pdf, pages });
          setErrors([]);
        } else {
          setErrors(out.errors.length ? out.errors : [s.unknownError]);
        }
        setEngine({ stage: out.ok ? 'ready' : 'failed', progress: 1 });
      } while (queued.current);
    } catch (error) {
      console.error(error);
      setEngine({ stage: 'error', progress: 0 });
    } finally {
      running.current = false;
    }
  }

  // Once the engine is running, the preview follows every edit.
  const live = engine.stage === 'ready' || engine.stage === 'failed';
  useEffect(() => {
    if (!live) return undefined;
    const timer = setTimeout(compile, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const fileName = (cv.name.trim() || 'cv').replace(/[^\p{L}\d.-]+/gu, '_');
  const flash = (message) => {
    setNotice(message);
    setTimeout(() => setNotice(null), 2500);
  };

  const busy = engine.stage === 'loading' || engine.stage === 'compiling';

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented" role="tablist" aria-label={s.editor} style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            {['form', 'latex'].map((id) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
                {s.tabs[id]}
              </button>
            ))}
          </div>

          {tab === 'form' ? (
            <>
              {custom !== null && (
                <p className="form-status form-status--error" role="status">
                  {s.customNote}{' '}
                  <button type="button" className="text-btn" onClick={() => setCustom(null)}>
                    <TbRefresh aria-hidden="true" /> {s.resetSource}
                  </button>
                </p>
              )}
              <fieldset className="panel-group">
                <legend>{s.design}</legend>
                <div className="segmented" role="radiogroup" aria-label={s.template}>
                  {TEMPLATES.map((key) => (
                    <label key={key} className={cv.template === key ? 'active' : ''}>
                      <input type="radio" name="cv-template" value={key} checked={cv.template === key} onChange={() => set('template')(key)} className="visually-hidden" />
                      {s.templates[key]}
                    </label>
                  ))}
                </div>
                {cv.template === 'modern' && (
                  <div className="resume-accents" role="radiogroup" aria-label={s.accent}>
                    {ACCENTS.map((hex) => (
                      <label key={hex} className={`resume-accent${cv.accent === hex ? ' active' : ''}`} style={{ background: `#${hex}` }} title={`#${hex}`}>
                        <input type="radio" name="cv-accent" value={hex} checked={cv.accent === hex} onChange={() => set('accent')(hex)} className="visually-hidden" />
                        <span className="visually-hidden">#{hex}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>

              <fieldset className="panel-group">
                <legend>{s.personal}</legend>
                <div className="resume-grid">
                  {PERSONAL.map((key) => (
                    <div className="field" key={key}>
                      <label htmlFor={`cv-${key}`}>{s.fields[key]}</label>
                      <input
                        id={`cv-${key}`}
                        type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
                        value={cv[key]}
                        placeholder={s.placeholders[key]}
                        onChange={(e) => set(key)(e.target.value)}
                        autoComplete={{ name: 'name', email: 'email', phone: 'tel', location: 'address-level2', website: 'url' }[key] ?? 'off'}
                      />
                    </div>
                  ))}
                </div>
              </fieldset>

              <fieldset className="panel-group">
                <legend>{s.sections.summary}</legend>
                <div className="field">
                  <label htmlFor="cv-summary" className="visually-hidden">
                    {s.sections.summary}
                  </label>
                  <textarea id="cv-summary" rows={4} value={cv.summary} placeholder={s.placeholders.summary} onChange={(e) => set('summary')(e.target.value)} />
                </div>
              </fieldset>

              {Object.keys(LISTS).map((list) => (
                <EntryList key={list} list={list} items={cv[list]} onChange={set(list)} s={s} />
              ))}
              <p className="field-hint">{s.bulletsHint}</p>
            </>
          ) : (
            <div className="panel-group">
              <div className="field text-editor">
                <div className="text-editor__head">
                  <label htmlFor="cv-source">{s.sourceLabel}</label>
                  <div className="text-editor__tools">
                    <button type="button" className="text-btn" onClick={async () => flash((await copyText(source)) ? t.textCommon.copied : t.textCommon.copyFailed)}>
                      <TbClipboardCopy aria-hidden="true" /> {t.textCommon.copy}
                    </button>
                    {custom !== null && (
                      <button type="button" className="text-btn" onClick={() => setCustom(null)}>
                        <TbRefresh aria-hidden="true" /> {s.resetSource}
                      </button>
                    )}
                  </div>
                </div>
                <textarea id="cv-source" className="resume-source" rows={28} spellCheck={false} value={source} onChange={(e) => setCustom(e.target.value)} />
                {notice && (
                  <p className="field-hint" role="status">
                    {notice}
                  </p>
                )}
              </div>
              <p className="field-hint">{s.sourceHint}</p>
            </div>
          )}
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            {engine.stage === 'idle' || engine.stage === 'error' ? (
              <>
                <button type="button" className="contact-btn" onClick={compile}>
                  <TbPlayerPlay aria-hidden="true" /> {s.create}
                </button>
                <p className="field-hint">{s.firstRun.replace('{size}', DOWNLOAD_MB)}</p>
                {engine.stage === 'error' && (
                  <p className="form-status form-status--error" role="alert">
                    {s.engineError}
                  </p>
                )}
              </>
            ) : (
              <div className="tool-actions">
                <button type="button" className="contact-btn" disabled={!result} onClick={() => saveBlob(new Blob([result.pdf], { type: 'application/pdf' }), `${fileName}.pdf`)}>
                  <TbDownload aria-hidden="true" /> {s.downloadPdf}
                </button>
                <button type="button" className="social-btn" onClick={() => saveText(source, `${fileName}.tex`, 'application/x-tex')}>
                  <TbFileText aria-hidden="true" /> {s.downloadTex}
                </button>
              </div>
            )}
            {engine.stage === 'loading' && (
              <div className="tool-status" role="status">
                <p>
                  {s.loading} {Math.round(engine.progress * 100)}%
                </p>
                <progress className="tool-progress" max={100} value={Math.round(engine.progress * 100)} />
              </div>
            )}
            {engine.stage === 'compiling' && (
              <p className="field-hint" role="status">
                {s.compiling}
              </p>
            )}
            {errors.length > 0 && !busy && (
              <div className="form-status form-status--error" role="alert">
                <p>{s.compileError}</p>
                <ul className="resume-errors">
                  {errors.slice(0, 5).map((message, i) => (
                    <li key={i}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
            <label className="check-field">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {s.remember}
            </label>
            <p className="field-hint">{s.privacy}</p>
          </div>
          {result && (
            <div className="panel-group resume-preview" aria-label={s.preview} data-testid="cv-preview">
              {result.pages.map((url, i) => (
                <img key={i} src={url} alt={`${s.preview} ${i + 1}`} />
              ))}
            </div>
          )}
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="latex" how={s.how} faq={s.faq} />
    </section>
  );
}
