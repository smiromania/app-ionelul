import { useEffect, useMemo, useRef, useState } from 'react';
import { TbClipboardCopy, TbCode, TbDownload, TbLoader2, TbPhotoPlus, TbPlayerStop, TbSparkles, TbTrash } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveText } from '../../tools/files';
import { INPUT_ACCEPT, decodeFile, isSupportedInput } from '../../tools/image/codecs';
import { LANGUAGES, route } from '../../tools/translate/languages';

const TOOL = tools.find((tool) => tool.id === 'alt-text-generator');
const DETAILS = ['short', 'detailed', 'full'];
/** Florence-2 sees 768 px; a bigger copy only takes longer to send. */
const MODEL_SIZE = 768;
/** Screen readers and search engines read short alt text best. */
const RECOMMENDED = 125;

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const csvCell = (text) => `"${text.replace(/"/g, '""')}"`;

export default function AltTextGenerator() {
  const { locale, t } = useI18n();
  const s = t.altText;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [items, setItems] = useState([]); // [{ id, name, url, width, height, text, state: 'waiting' | 'working' | 'done' | 'error' }]
  const [detail, setDetail] = useState('short');
  const [language, setLanguage] = useState(() => (LANGUAGES.includes(locale) ? locale : 'en'));
  const [status, setStatus] = useState(null); // null | { stage: 'download', pct, model } | { stage: 'running', done, total }
  useJobActivity(status !== null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const captioner = useRef(null);
  const translator = useRef(null);
  const runRef = useRef(0);
  const itemsRef = useRef([]);
  itemsRef.current = items;

  useEffect(
    () => () => {
      captioner.current?.terminate();
      translator.current?.terminate();
      for (const item of itemsRef.current) URL.revokeObjectURL(item.url);
    },
    [],
  );

  const names = useMemo(() => {
    try {
      const display = new Intl.DisplayNames([locale], { type: 'language' });
      return Object.fromEntries(LANGUAGES.map((code) => [code, display.of(code)]));
    } catch {
      return Object.fromEntries(LANGUAGES.map((code) => [code, code]));
    }
  }, [locale]);

  function add(files) {
    const accepted = files.filter(isSupportedInput);
    setError(accepted.length < files.length ? t.imageTools.invalid.replace('{name}', files.find((f) => !isSupportedInput(f)).name) : null);
    setItems((current) => [
      ...current,
      ...accepted.map((file, i) => ({ id: `${Date.now()}-${i}-${file.name}`, file, name: file.name, url: URL.createObjectURL(file), text: '', state: 'waiting' })),
    ]);
  }

  function update(id, patch) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function run() {
    const run = ++runRef.current;
    const todo = items.filter((item) => item.state !== 'done' || item.detail !== detail || item.language !== language);
    if (!todo.length) return;
    try {
      if (!captioner.current) {
        const { createCaptioner } = await import('../../tools/caption/client');
        captioner.current = createCaptioner({ onDownload: ({ loaded, total }) => setStatus({ stage: 'download', model: 'caption', pct: Math.round((loaded / total) * 100) }) });
      }
      const steps = language === 'en' ? [] : route('en', language);
      if (steps.length && !translator.current) {
        const { createTranslator } = await import('../../tools/translate/client');
        translator.current = createTranslator({ onDownload: ({ loaded, total }) => setStatus({ stage: 'download', model: 'translate', pct: Math.round((loaded / total) * 100) }) });
      }
      let done = 0;
      for (const item of todo) {
        if (runRef.current !== run) return;
        setStatus({ stage: 'running', done, total: todo.length });
        update(item.id, { state: 'working' });
        try {
          const bitmap = await decodeFile(item.file);
          const scale = Math.min(1, MODEL_SIZE / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          // Transparent images get a white background, as most pages show them.
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close?.();
          const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let text = await captioner.current.caption(canvas.width, canvas.height, rgba, detail);
          if (steps.length) [text] = await translator.current.translate([text], steps);
          if (runRef.current !== run) return;
          update(item.id, { text, state: 'done', detail, language });
        } catch (err) {
          if (err.message === 'cancelled') return;
          console.error(err);
          update(item.id, { state: 'error' });
        }
        done++;
      }
      setStatus(null);
    } catch (err) {
      if (err.message === 'cancelled') return;
      console.error(err);
      setStatus(null);
      setError(s.error);
    }
  }

  function stop() {
    runRef.current++;
    captioner.current?.terminate();
    captioner.current = null;
    translator.current?.terminate();
    translator.current = null;
    setItems((current) => current.map((item) => (item.state === 'working' ? { ...item, state: 'waiting' } : item)));
    setStatus(null);
  }

  async function flash(text) {
    setNotice((await copyText(text)) ? t.textCommon.copied : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  }

  const busy = status !== null;
  const done = items.filter((item) => item.state === 'done');
  const html = (item) => `<img src="${escapeHtml(item.name)}" alt="${escapeHtml(item.text)}">`;
  const statusText = !busy
    ? null
    : status.stage === 'download'
      ? (status.model === 'caption' ? s.downloading : s.downloadingTranslation).replace('{pct}', status.pct)
      : s.running.replace('{done}', status.done + 1).replace('{total}', status.total);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <FileDrop
            onFiles={add}
            accept={INPUT_ACCEPT}
            multiple
            icon={TbPhotoPlus}
            title={s.drop}
            hint={t.tool.drop.hint}
            formats={t.imageTools.formats}
            error={error ?? undefined}
          />

          {items.length > 0 && (
            <ul className="alt-list">
              {items.map((item) => (
                <li key={item.id} className="alt-item">
                  <img src={item.url} alt="" />
                  <div className="alt-item__body">
                    <div className="alt-item__head">
                      <strong>{item.name}</strong>
                      <button type="button" className="text-btn" onClick={() => setItems((current) => current.filter((other) => other.id !== item.id))} disabled={busy} aria-label={s.remove.replace('{name}', item.name)}>
                        <TbTrash aria-hidden="true" />
                      </button>
                    </div>
                    {item.state === 'working' ? (
                      <p className="field-hint">
                        <TbLoader2 className="spin" aria-hidden="true" /> {s.describing}
                      </p>
                    ) : item.state === 'error' ? (
                      <p className="form-status form-status--error">{s.itemError}</p>
                    ) : item.state === 'done' ? (
                      <>
                        <textarea
                          rows={detail === 'short' ? 2 : 4}
                          value={item.text}
                          onChange={(event) => update(item.id, { text: event.target.value })}
                          aria-label={s.altFor.replace('{name}', item.name)}
                          lang={item.language}
                        />
                        <div className="alt-item__foot">
                          <small className={`field-hint${item.text.length > RECOMMENDED ? ' up-warn' : ''}`}>
                            {s.count.replace('{n}', item.text.length)}
                            {item.text.length > RECOMMENDED && ` · ${s.long.replace('{max}', RECOMMENDED)}`}
                          </small>
                          <div className="text-btn-row">
                            <button type="button" className="text-btn" onClick={() => flash(item.text)}>
                              <TbClipboardCopy aria-hidden="true" /> {s.copy}
                            </button>
                            <button type="button" className="text-btn" onClick={() => flash(html(item))}>
                              <TbCode aria-hidden="true" /> {s.copyHtml}
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="field-hint">{s.waiting}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {notice && (
            <p className="field-hint" role="status">
              {notice}
            </p>
          )}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.settings}</legend>
            <div className="field">
              <span className="field-label">{s.detail}</span>
              <div className="up-models" role="radiogroup" aria-label={s.detail}>
                {DETAILS.map((key) => (
                  <label key={key} className={`up-model${detail === key ? ' active' : ''}`}>
                    <input type="radio" name="alt-detail" className="visually-hidden" checked={detail === key} disabled={busy} onChange={() => setDetail(key)} />
                    <strong>{s.details[key].name}</strong>
                    <span>{s.details[key].text}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="alt-language">{s.language}</label>
              <select id="alt-language" value={language} disabled={busy} onChange={(event) => setLanguage(event.target.value)}>
                {LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {names[code]}
                  </option>
                ))}
              </select>
              <small className="field-hint">{language === 'en' ? s.englishHint : s.translateHint}</small>
            </div>

            {busy ? (
              <div className="up-progress" role="status">
                <p className="field-hint">
                  <TbLoader2 className="spin" aria-hidden="true" /> {statusText}
                </p>
                <button type="button" className="social-btn" onClick={stop}>
                  <TbPlayerStop aria-hidden="true" /> {s.stop}
                </button>
              </div>
            ) : (
              <button type="button" className="contact-btn" onClick={run} disabled={!items.length}>
                <TbSparkles aria-hidden="true" /> {done.length ? s.again : s.run}
              </button>
            )}
            <p className="field-hint">{s.size}</p>
          </fieldset>

          {done.length > 0 && (
            <fieldset className="panel-group">
              <legend>{s.exportHeading}</legend>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => saveText(['file,alt', ...done.map((item) => `${csvCell(item.name)},${csvCell(item.text)}`)].join('\n'), 'alt-text.csv', 'text/csv')}>
                  <TbDownload aria-hidden="true" /> CSV
                </button>
                <button type="button" className="social-btn" onClick={() => saveText(JSON.stringify(done.map((item) => ({ file: item.name, alt: item.text })), null, 2), 'alt-text.json', 'application/json')}>
                  <TbDownload aria-hidden="true" /> JSON
                </button>
                <button type="button" className="social-btn" onClick={() => flash(done.map(html).join('\n'))}>
                  <TbCode aria-hidden="true" /> {s.copyAllHtml}
                </button>
              </div>
            </fieldset>
          )}
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="altText" how={s.how} faq={s.faq} />
    </section>
  );
}
