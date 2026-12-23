import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TbCopy, TbDownload, TbLoader2, TbPhotoPlus, TbRotateClockwise2, TbTrash, TbX } from 'react-icons/tb';
import JobPip from '../../components/tool/JobPip';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { LOCALE_INFO } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { INPUT_ACCEPT, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { flattenPage, removeShadows, textAxis } from '../../tools/pdf/photo';

const TOOL = tools.find((tool) => tool.id === 'ocr');

const LANGUAGES = ['eng', 'ron', 'deu', 'fra', 'spa', 'ita', 'hun', 'por', 'nld', 'pol', 'ces', 'bul', 'ukr', 'tur'];
/** Tesseract reads best when text is ~20-40 px tall: scale small images up, huge ones down. */
const MIN_SIDE = 1800;
const MAX_SIDE = 4000;

let nextId = 1;

/** The source drawn at most MAX_SIDE on its longest side, for page detection. */
function capped(bitmap) {
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Image -> canvas ready for OCR: rotated, scaled to a good size, and with
 * `enhance`, grey with shadows evened out and contrast stretched (helps
 * photos of paper).
 */
function prepare(source, rotation, enhance) {
  const odd = rotation % 180 !== 0;
  const w = odd ? source.height : source.width;
  const h = odd ? source.width : source.height;
  const longest = Math.max(w, h);
  const scale = longest < MIN_SIDE ? MIN_SIDE / longest : longest > MAX_SIDE ? MAX_SIDE / longest : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(source, (-source.width * scale) / 2, (-source.height * scale) / 2, source.width * scale, source.height * scale);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return enhance ? removeShadows(canvas) : canvas;
}

/** Below this overall confidence, the page may be upside down: worth reading the other way too. */
const RETRY_CONFIDENCE = 70;

function confidenceClass(confidence) {
  if (confidence >= 85) return 'high';
  if (confidence >= 60) return 'mid';
  return 'low';
}

export default function OcrTool() {
  const { locale, t, to } = useI18n();
  const s = t.ocrTool;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [items, setItems] = useState([]); // { id, name, rotation (null: automatic), applied, status, result, preview, edited, progress }
  const [selectedId, setSelectedId] = useState(null);
  const [languages, setLanguages] = useState(() => LOCALE_INFO[locale].ocr.filter((code) => LANGUAGES.includes(code)));
  const [enhance, setEnhance] = useState(true);
  const [layout, setLayout] = useState('paragraphs'); // paragraphs | lines
  const [showBoxes, setShowBoxes] = useState(true);
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  const bitmaps = useRef(new Map());
  const workerRef = useRef(null); // { languages, worker }
  const generation = useRef(0);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });

  const update = (id, patch) => setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const langKey = languages.join('+');
  const settingsKey = `${langKey}|${enhance}`;

  async function addFiles(files) {
    setLoading(true);
    const failed = [];
    const added = [];
    for (const file of files) {
      if (!isSupportedInput(file)) {
        failed.push(t.imageTools.invalid.replace('{name}', file.name));
        continue;
      }
      try {
        const bitmap = await decodeFile(file);
        const id = nextId++;
        bitmaps.current.set(id, bitmap);
        added.push({ id, name: file.name, rotation: null, applied: 0, status: 'pending', result: null, resultKey: null, preview: null, edited: null });
      } catch (error) {
        console.error(error);
        failed.push(t.imageTools.invalid.replace('{name}', file.name));
      }
    }
    setItems((current) => [...current, ...added]);
    setSelectedId((current) => current ?? added[0]?.id ?? null);
    setErrors(failed);
    setLoading(false);
  }

  function remove(id) {
    bitmaps.current.get(id)?.close();
    bitmaps.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  }

  // Recognize whatever is out of date, one image at a time.
  const keyOf = (item) => `${settingsKey}|${item.rotation ?? 'auto'}`;
  const pendingIds = items
    .filter((item) => item.resultKey !== keyOf(item))
    .map((item) => item.id)
    .join(',');
  useEffect(() => {
    if (!pendingIds || !langKey) return undefined;
    const run = ++generation.current;
    const timer = setTimeout(async () => {
      const { createOcr, recognize } = await import('../../tools/pdf/ocr');
      if (workerRef.current?.languages !== langKey) {
        await workerRef.current?.worker.terminate();
        let progressId = null;
        workerRef.current = {
          languages: langKey,
          worker: await createOcr(langKey, (fraction) => progressId && update(progressId, { progress: Math.round(fraction * 100) })),
          setProgressId: (id) => {
            progressId = id;
          },
        };
      }
      for (const id of pendingIds.split(',').map(Number)) {
        if (run !== generation.current) return;
        const item = itemsRef.current.find((i) => i.id === id);
        const bitmap = bitmaps.current.get(id);
        if (!item || !bitmap) continue;
        const key = keyOf(item);
        update(id, { status: 'working', progress: 0 });
        try {
          const source = enhance ? flattenPage(capped(bitmap)) : bitmap;
          const read = async (rotation) => {
            const canvas = prepare(source, rotation, enhance);
            workerRef.current.setProgressId(id);
            const result = await recognize(workerRef.current.worker, canvas, { romanian: languages.includes('ron') });
            return { canvas, result, rotation };
          };
          // Unless turned by hand: the way the lines run, then the other way
          // up if the text reads poorly (upside down or on the wrong side).
          let best = await read(item.rotation ?? textAxis(source));
          if (item.rotation == null && best.result.confidence < RETRY_CONFIDENCE && run === generation.current) {
            const other = await read((best.rotation + 180) % 360);
            if (other.result.confidence > best.result.confidence + 5) best = other;
          }
          if (run !== generation.current) return;
          const { canvas, result, rotation } = best;
          update(id, { status: 'done', result, resultKey: key, edited: null, applied: rotation, preview: canvas.toDataURL('image/jpeg', 0.8) });
        } catch (error) {
          console.error(error);
          if (run !== generation.current) return;
          update(id, { status: 'error', resultKey: key });
        }
      }
    }, 300);
    return () => clearTimeout(timer);
    // keyOf/enhance are part of settingsKey, which pendingIds already reflects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingIds, settingsKey]);

  useEffect(() => () => workerRef.current?.worker.terminate(), []);

  const textOf = (item) => {
    if (item.edited != null) return item.edited;
    if (!item.result) return '';
    return layout === 'lines'
      ? item.result.paragraphLines.map((lines) => lines.join('\n')).join('\n\n')
      : item.result.paragraphs.join('\n\n');
  };
  const allText = items
    .filter((item) => item.result)
    .map((item) => (items.length > 1 ? `--- ${item.name} ---\n\n${textOf(item)}` : textOf(item)))
    .join('\n\n');

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const busy = items.some((item) => item.status === 'working' || item.resultKey !== keyOf(item));
  const readCount = items.filter((item) => item.resultKey === keyOf(item)).length;
  const working = items.find((item) => item.status === 'working' && item.resultKey !== keyOf(item));
  const readShare = items.length ? (readCount + (working?.progress ?? 0) / 100) / items.length : 0;

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(s.copied);
    } catch {
      setNotice(s.copyFailed);
    }
    setTimeout(() => setNotice(null), 2500);
  }

  function toggleLanguage(code) {
    setLanguages((current) =>
      current.includes(code) ? (current.length > 1 ? current.filter((c) => c !== code) : current) : [...current, code],
    );
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {items.length === 0 ? (
        <FileDrop
          onFiles={addFiles}
          accept={INPUT_ACCEPT}
          multiple
          title={s.dropTitle}
          hint={t.tool.drop.hint}
          formats={t.imageTools.formats}
          cameraLabel={t.tool.drop.camera}
          busyLabel={loading ? t.imageTools.list.adding : undefined}
          error={errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            <div className="ocr-files">
              {items.map((item) => (
                <div key={item.id} className={`ocr-file${item.id === selectedId ? ' ocr-file--selected' : ''}`}>
                  <button type="button" className="ocr-file__name" onClick={() => setSelectedId(item.id)} aria-pressed={item.id === selectedId}>
                    {(item.status === 'working' || item.resultKey !== keyOf(item)) && <TbLoader2 className="spin" aria-hidden="true" />}
                    {item.name}
                    {item.status === 'working' && item.progress != null && <span className="ocr-file__progress">{item.progress}%</span>}
                  </button>
                  <button type="button" className="pdf-file__remove" title={s.remove} onClick={() => remove(item.id)}>
                    <TbX aria-hidden="true" />
                    <span className="visually-hidden">{s.remove}</span>
                  </button>
                </div>
              ))}
              <label className="social-btn pdf-toolbar__add">
                <TbPhotoPlus aria-hidden="true" /> {t.imageTools.list.add}
                <input
                  type="file"
                  accept={INPUT_ACCEPT}
                  multiple
                  className="visually-hidden"
                  onChange={(event) => {
                    addFiles([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
            {busy && (
              <div className="tool-actions">
                <JobPip value={readShare} text={`${s.reading} ${Math.round(readShare * 100)}%`} />
              </div>
            )}
            {errors.length > 0 && (
              <p className="form-status form-status--error" role="alert">
                {errors.join(' ')}
              </p>
            )}

            {selected && (
              <div className="ocr-view">
                <div className="ocr-image">
                  {selected.preview ? (
                    <div className="ocr-image__frame">
                      <img src={selected.preview} alt="" />
                      {showBoxes &&
                        selected.result?.lines.flatMap((line) =>
                          line.words.map((word, i) => (
                            <span
                              key={`${line.bbox.x0}-${line.bbox.y0}-${i}`}
                              className={`ocr-box ocr-box--${confidenceClass(word.confidence)}`}
                              title={`${word.text} (${Math.round(word.confidence)}%)`}
                              style={{
                                left: `${(word.bbox.x0 / selected.result.width) * 100}%`,
                                top: `${(word.bbox.y0 / selected.result.height) * 100}%`,
                                width: `${((word.bbox.x1 - word.bbox.x0) / selected.result.width) * 100}%`,
                                height: `${((word.bbox.y1 - word.bbox.y0) / selected.result.height) * 100}%`,
                              }}
                            />
                          )),
                        )}
                    </div>
                  ) : (
                    <div className="tool-status">
                      <p className="tool-status__label">
                        {s.reading} {selected.progress != null && <span className="tool-status__value">{selected.progress}%</span>}
                      </p>
                      <progress className="tool-progress" max={100} value={selected.progress ?? 0} />
                      <p className="field-hint">{s.firstRun}</p>
                    </div>
                  )}
                  <div className="tool-actions">
                    <button
                      type="button"
                      className="social-btn"
                      onClick={() => update(selected.id, { rotation: ((selected.rotation ?? selected.applied) + 90) % 360, preview: null })}
                    >
                      <TbRotateClockwise2 aria-hidden="true" /> {s.rotate}
                    </button>
                  </div>
                  {selected.result && (
                    <p className="field-hint">
                      {s.confidence.replace('{n}', Math.round(selected.result.confidence))}{' '}
                      <span className="ocr-legend ocr-legend--high">{s.legend.high}</span>{' '}
                      <span className="ocr-legend ocr-legend--mid">{s.legend.mid}</span>{' '}
                      <span className="ocr-legend ocr-legend--low">{s.legend.low}</span>
                    </p>
                  )}
                </div>

                <div className="field ocr-text">
                  <label htmlFor="ocr-text">{s.textLabel}</label>
                  <textarea
                    id="ocr-text"
                    rows={14}
                    value={textOf(selected)}
                    placeholder={selected.result && !textOf(selected) ? s.noText : ''}
                    onChange={(e) => update(selected.id, { edited: e.target.value })}
                  />
                  <div className="tool-actions">
                    <button type="button" className="social-btn" disabled={!textOf(selected)} onClick={() => copy(textOf(selected))}>
                      <TbCopy aria-hidden="true" /> {s.copy}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              <fieldset className="check-group">
                <legend>{s.languages}</legend>
                <div className="ico-sizes">
                  {LANGUAGES.map((code) => (
                    <label key={code} className="check-field">
                      <input type="checkbox" checked={languages.includes(code)} onChange={() => toggleLanguage(code)} />
                      {s.languageNames[code]}
                    </label>
                  ))}
                </div>
                <p className="field-hint">{s.languagesHint}</p>
              </fieldset>
              <label className="check-field">
                <input type="checkbox" checked={enhance} onChange={(e) => setEnhance(e.target.checked)} />
                {s.enhance}
              </label>
              <div className="segmented" role="radiogroup" aria-label={s.layout}>
                {['paragraphs', 'lines'].map((value) => (
                  <label key={value} className={layout === value ? 'active' : ''}>
                    <input
                      type="radio"
                      name="ocr-layout"
                      checked={layout === value}
                      onChange={() => setLayout(value)}
                      className="visually-hidden"
                    />
                    {s.layouts[value]}
                  </label>
                ))}
              </div>
              <label className="check-field">
                <input type="checkbox" checked={showBoxes} onChange={(e) => setShowBoxes(e.target.checked)} />
                {s.showBoxes}
              </label>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.export}</legend>
              <div className="tool-actions">
                <button
                  type="button"
                  className="contact-btn"
                  disabled={!allText || busy}
                  onClick={() => saveBlob(new Blob([allText], { type: 'text/plain;charset=utf-8' }), 'ocr.txt')}
                >
                  <TbDownload aria-hidden="true" /> {s.downloadTxt}
                </button>
                <button type="button" className="social-btn" disabled={!allText || busy} onClick={() => copy(allText)}>
                  <TbCopy aria-hidden="true" /> {s.copyAll}
                </button>
              </div>
              {notice && (
                <p className="field-hint" role="status">
                  {notice}
                </p>
              )}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  for (const bitmap of bitmaps.current.values()) bitmap.close();
                  bitmaps.current.clear();
                  setItems([]);
                  setSelectedId(null);
                }}
              >
                <TbTrash aria-hidden="true" /> {t.imageTools.list.clear}
              </button>
              <p className="field-hint">
                {s.pdfHint}{' '}
                <Link to={to('/pdf-tools')} className="link-normal">
                  {t.tools['pdf-tools'].name}
                </Link>
              </p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="tesseract" how={s.how} faq={s.faq} />
    </section>
  );
}
