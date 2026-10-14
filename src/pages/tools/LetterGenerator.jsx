import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TbClipboardCopy, TbFileTypeDocx, TbFileTypePdf, TbMail } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveBlob } from '../../tools/files';
import { CURRENCIES, DOCS, LETTER_LANGUAGES, PARTY_FIELDS, letterText, loadTemplates, missingFields, renderLetter } from '../../tools/legal/letters';

const TOOL = tools.find((tool) => tool.id === 'letter-generator');
const GROUPS = ['gdpr', 'money', 'deed'];
const SAVED = 'letters.sender';
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
const subscribeNever = () => () => {};
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** The remembered sender as stored (a string, so the snapshot is stable); null on the server. */
function readSaved() {
  try {
    return localStorage.getItem(SAVED);
  } catch {
    return null;
  }
}
function parseSaved(raw) {
  try {
    return JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
}

/** One form field, by type. */
function Field({ id, type = 'text', label, hint, value, onChange }) {
  const inputId = `lt-${id}`;
  if (type === 'check') {
    return (
      <label className="check-field">
        <input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
        {label}
      </label>
    );
  }
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      {type === 'textarea' ? (
        <textarea id={inputId} rows={3} value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
      ) : type === 'currency' ? (
        <select id={inputId} value={value ?? 'RON'} onChange={(event) => onChange(event.target.value)}>
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={inputId}
          type={type === 'number' ? 'number' : type === 'date' ? 'date' : type === 'email' ? 'email' : 'text'}
          inputMode={type === 'number' ? 'decimal' : undefined}
          min={type === 'number' ? '0' : undefined}
          step={type === 'number' ? 'any' : undefined}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {hint && <small className="field-hint">{hint}</small>}
    </div>
  );
}

export default function LetterGenerator() {
  const { locale, t } = useI18n();
  const s = t.letters;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const today = useSyncExternalStore(subscribeNever, localToday, () => '');
  const [docId, setDocId] = useState('gdprAccess');
  const [langChoice, setLang] = useState(null);
  const lang = langChoice ?? (LETTER_LANGUAGES.includes(locale) ? locale : 'en');
  const [templates, setTemplates] = useState({});
  const [values, setValues] = useState(() => Object.fromEntries(Object.values(DOCS).flatMap((doc) => doc.fields.filter((f) => f.value !== undefined).map((f) => [f.id, f.value]))));
  const savedRaw = useSyncExternalStore(subscribeNever, readSaved, () => null);
  const saved = useMemo(() => parseSaved(savedRaw), [savedRaw]);
  const [rememberChoice, setRemember] = useState(null);
  const remember = rememberChoice ?? Boolean(saved);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  // Templates per language are separate chunks; load the chosen one.
  useEffect(() => {
    let live = true;
    if (!templates[lang]) loadTemplates(lang).then((loaded) => live && setTemplates((old) => ({ ...old, [lang]: loaded })));
    return () => {
      live = false;
    };
  }, [lang, templates]);

  const form = useMemo(() => ({ ...(saved ?? {}), ...values, date: values.date ?? today }), [saved, values, today]);
  const set = (id) => (value) => setValues((old) => ({ ...old, [id]: value }));
  const doc = DOCS[docId];
  const deed = doc.layout === 'deed';

  const letter = useMemo(() => (templates[lang] ? renderLetter(templates[lang], docId, form, lang) : null), [templates, lang, docId, form]);
  const missing = missingFields(docId, form);

  function persist() {
    try {
      if (remember) localStorage.setItem(SAVED, JSON.stringify(Object.fromEntries(PARTY_FIELDS.sender.map((id) => [id, form[id] ?? '']).concat([['place', form.place ?? '']]))));
      else localStorage.removeItem(SAVED);
    } catch {
      // Private windows may refuse storage; remembering is only a convenience.
    }
  }

  const base = () => `${s.docs[docId].file}-${form.date || 'document'}`;
  async function download(kind) {
    setBusy(true);
    setNotice(null);
    persist();
    try {
      const { letterDocx, letterPdf } = await import('../../tools/legal/letterFiles');
      if (kind === 'pdf') saveBlob(new Blob([await letterPdf(letter, { author: form.senderName ?? '' })], { type: 'application/pdf' }), `${base()}.pdf`);
      else saveBlob(new Blob([letterDocx(letter)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${base()}.docx`);
    } catch (failure) {
      console.error(failure);
      setNotice({ error: s.error });
    } finally {
      setBusy(false);
    }
  }

  const languageNames = useMemo(() => new Intl.DisplayNames([locale], { type: 'language' }), [locale]);
  const mailto = letter && !deed && form.recipientEmail ? `mailto:${encodeURIComponent(form.recipientEmail.trim())}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(letterText({ blocks: letter.blocks.filter((b) => b.type !== 'from' && b.type !== 'to') }))}` : null;

  const partyFields = (ids) =>
    ids.map((id) => <Field key={id} id={id} type={id.endsWith('Email') ? 'email' : id.endsWith('Address') ? 'textarea' : 'text'} label={s.fields[id]} hint={s.hints[id]} value={form[id]} onChange={set(id)} />);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="lt-workspace">
        <div className="lt-form">
          <div className="panel-group">
            <div className="field">
              <label htmlFor="lt-doc">{s.docLabel}</label>
              <select id="lt-doc" value={docId} onChange={(event) => setDocId(event.target.value)}>
                {GROUPS.map((group) => (
                  <optgroup key={group} label={s.groups[group]}>
                    {Object.keys(DOCS)
                      .filter((id) => DOCS[id].group === group)
                      .map((id) => (
                        <option key={id} value={id}>
                          {s.docs[id].name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <small className="field-hint">{s.docs[docId].hint}</small>
            </div>
            <div className="field">
              <label htmlFor="lt-lang">{s.languageLabel}</label>
              <select id="lt-lang" value={lang} onChange={(event) => setLang(event.target.value)}>
                {LETTER_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {languageNames.of(code)}
                  </option>
                ))}
              </select>
              <small className="field-hint">{s.languageHint}</small>
            </div>
          </div>

          <fieldset className="panel-group">
            <legend>{deed ? s.principalHeading : s.senderHeading}</legend>
            {partyFields(PARTY_FIELDS.sender.filter((id) => deed || id !== 'senderId'))}
            <label className="check-field">
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              {s.remember}
            </label>
          </fieldset>

          {!deed && (
            <fieldset className="panel-group">
              <legend>{s.recipientHeading}</legend>
              {partyFields(PARTY_FIELDS.recipient)}
            </fieldset>
          )}

          <fieldset className="panel-group">
            <legend>{s.detailsHeading}</legend>
            {doc.fields.map((field) => (
              <Field key={field.id} id={field.id} type={field.type} label={s.fields[field.id]} hint={s.hints[field.id]} value={form[field.id]} onChange={set(field.id)} />
            ))}
            <div className="lt-row">
              <Field id="place" label={s.fields.place} value={form.place} onChange={set('place')} />
              <Field id="date" type="date" label={s.fields.date} value={form.date} onChange={set('date')} />
            </div>
          </fieldset>
        </div>

        <div className="lt-side">
          <div className="lt-paper" aria-label={s.preview} lang={lang}>
            {letter?.blocks.map((block, i) => {
              switch (block.type) {
                case 'from':
                case 'to':
                  return (
                    <div key={i} className={`lt-${block.type}`}>
                      {block.lines.map((line, j) => (
                        <div key={j}>{line}</div>
                      ))}
                    </div>
                  );
                case 'placeDate':
                  return (
                    <p key={i} className="lt-date">
                      {block.text}
                    </p>
                  );
                case 'title':
                  return (
                    <h2 key={i} className="lt-title">
                      {block.text}
                    </h2>
                  );
                case 'subject':
                  return (
                    <p key={i} className="lt-subject">
                      {block.label} {block.text}
                    </p>
                  );
                case 'list':
                  return (
                    <ul key={i}>
                      {block.items.map((item, j) => (
                        <li key={j}>{item}</li>
                      ))}
                    </ul>
                  );
                case 'signature':
                  return (
                    <div key={i} className="lt-signature">
                      <small>{block.label}</small>
                      <span />
                      <div>{block.name}</div>
                    </div>
                  );
                default:
                  return <p key={i}>{block.text}</p>;
              }
            })}
          </div>

          <div className="panel-group">
            {missing.length > 0 && <p className="field-hint">{fill(s.missing, { fields: missing.map((id) => s.fields[id]).join(', ') })}</p>}
            <div className="tool-actions">
              <button type="button" className="contact-btn" disabled={!letter || busy} onClick={() => download('pdf')}>
                <TbFileTypePdf aria-hidden="true" /> {s.downloadPdf}
              </button>
              <button type="button" className="social-btn" disabled={!letter || busy} onClick={() => download('docx')}>
                <TbFileTypeDocx aria-hidden="true" /> {s.downloadDocx}
              </button>
            </div>
            <div className="tool-actions">
              <button
                type="button"
                className="social-btn"
                disabled={!letter}
                onClick={async () => {
                  persist();
                  setNotice((await copyText(letterText(letter))) ? { ok: t.textCommon.copied } : { error: t.textCommon.copyFailed });
                }}
              >
                <TbClipboardCopy aria-hidden="true" /> {s.copyText}
              </button>
              {mailto && (
                <a className="social-btn" href={mailto} onClick={persist}>
                  <TbMail aria-hidden="true" /> {s.email}
                </a>
              )}
            </div>
            {notice && (
              <p className={`form-status${notice.error ? ' form-status--error' : ''}`} role="status">
                {notice.error ?? notice.ok}
              </p>
            )}
            <p className="field-hint">{s.sendTips[doc.group]}</p>
            <p className="field-hint">{s.privacy}</p>
          </div>
        </div>
      </div>

      <ToolFooter tool={TOOL} credits="letters" how={s.how} faq={s.faq} />
    </section>
  );
}
