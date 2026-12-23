import { useEffect, useRef, useState } from 'react';
import { TbArrowDown, TbArrowUp, TbDownload, TbMovie, TbPhotoPlus, TbTrash, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import HexColorField from '../../components/tool/HexColorField';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { INPUT_ACCEPT, decodeFileShrunk, formatBytes, isSupportedInput, releaseCanvas, saveBlob } from '../../tools/image/codecs';
import { encodeGif, makeFrame } from '../../tools/image/gif';
import { yieldToMain } from '../../tools/yieldToMain';

/** Frames are at most 1080 px wide, so more source pixels only cost memory. */
const MAX_SHORT_SIDE = 1920;

const TOOL = tools.find((tool) => tool.id === 'gif-maker');

const MAX_FRAMES = 60;
const DEFAULTS = { width: 480, delay: 500, fit: 'cover', background: '#ffffff', loop: true };

let nextId = 1;

function thumbnail(bitmap) {
  const scale = Math.min(1, 96 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.7);
  releaseCanvas(canvas);
  return url;
}

export default function GifMaker() {
  const { locale, t } = useI18n();
  const s = t.gifMaker;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [images, setImages] = useState([]); // { id, name, bitmap, thumb }
  const [settings, setSettings] = useState(DEFAULTS);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null); // frames encoded so far
  useJobActivity(progress !== null);
  const [result, setResult] = useState(null); // { blob, url }
  const previewRef = useRef(null);
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));

  // A finished GIF is out of date as soon as anything changes.
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);
  const dirty = () => setResult(null);

  async function add(files) {
    setError(null);
    setLoading(true);
    const added = [];
    let failed = false;
    for (const file of files) {
      await yieldToMain();
      if (images.length + added.length >= MAX_FRAMES) break;
      if (!isSupportedInput(file)) {
        failed = true;
        continue;
      }
      try {
        const bitmap = await decodeFileShrunk(file, MAX_SHORT_SIDE);
        added.push({ id: nextId++, name: file.name, bitmap, thumb: thumbnail(bitmap) });
      } catch (decodeError) {
        console.error(decodeError);
        failed = true;
      }
    }
    setImages((current) => [...current, ...added]);
    setResult(null);
    if (failed) setError(t.tool.drop.invalid);
    setLoading(false);
  }

  function frameSize() {
    const first = images[0].bitmap;
    const width = Math.min(settings.width, first.width);
    return { width, height: Math.max(1, Math.round((first.height / first.width) * width)) };
  }

  function buildFrames() {
    const { width, height } = frameSize();
    return images.map((image) => makeFrame(image.bitmap, width, height, settings.fit, settings.background));
  }

  // Live preview: the frames play on a canvas at the chosen speed.
  useEffect(() => {
    if (!images.length || !previewRef.current) return undefined;
    const { width, height } = frameSize();
    const frames = images.map((image) => makeFrame(image.bitmap, Math.min(width, 480), Math.round((height / width) * Math.min(width, 480)), settings.fit, settings.background));
    const target = previewRef.current;
    target.width = frames[0].width;
    target.height = frames[0].height;
    const ctx = target.getContext('2d');
    let index = 0;
    const draw = () => {
      ctx.drawImage(frames[index % frames.length], 0, 0);
      index++;
    };
    draw();
    const timer = frames.length > 1 ? setInterval(draw, settings.delay) : null;
    return () => clearInterval(timer);
    // frameSize reads images and settings, which are already dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images, settings.width, settings.delay, settings.fit, settings.background]);

  async function create() {
    setProgress(0);
    setError(null);
    try {
      const blob = await encodeGif(buildFrames(), { delay: settings.delay, loop: settings.loop, onProgress: setProgress });
      setResult({ blob, url: URL.createObjectURL(blob) });
    } catch (encodeError) {
      console.error(encodeError);
      setError(s.error);
    } finally {
      setProgress(null);
    }
  }

  function move(index, delta) {
    setImages((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
    dirty();
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {images.length === 0 ? (
        <FileDrop
          onFiles={add}
          accept={INPUT_ACCEPT}
          multiple
          title={t.tool.drop.titleMultiple}
          hint={s.dropHint.replace('{max}', MAX_FRAMES)}
          formats={t.imageTools.formats}
          icon={TbMovie}
          busyLabel={loading ? t.imageTools.list.adding : undefined}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <PreviewDock>
              <canvas ref={previewRef} className="pe-canvas" aria-label={s.previewLabel} />
            </PreviewDock>
            <p className="field-hint">{s.previewHint}</p>
            <ul className="collage-list">
              {images.map((image, i) => (
                <li key={image.id} className="collage-list__item">
                  <img src={image.thumb} alt="" />
                  <span className="collage-list__name">
                    {i + 1}. {image.name}
                  </span>
                  <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} title={s.up}>
                    <TbArrowUp aria-hidden="true" />
                    <span className="visually-hidden">{s.up}</span>
                  </button>
                  <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === images.length - 1} title={s.down}>
                    <TbArrowDown aria-hidden="true" />
                    <span className="visually-hidden">{s.down}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      setImages((current) => current.filter((item) => item.id !== image.id));
                      dirty();
                    }}
                    title={s.remove}
                  >
                    <TbX aria-hidden="true" />
                    <span className="visually-hidden">{s.remove}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="tool-actions">
              <label className="social-btn" aria-busy={loading}>
                <TbPhotoPlus aria-hidden="true" /> {s.add}
                <input
                  type="file"
                  accept={INPUT_ACCEPT}
                  multiple
                  disabled={loading || images.length >= MAX_FRAMES}
                  className="visually-hidden"
                  onChange={(event) => {
                    add([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setImages([]);
                  dirty();
                }}
              >
                <TbTrash aria-hidden="true" /> {s.clear}
              </button>
            </div>
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <RangeField
                label={s.width}
                value={settings.width}
                min={120}
                max={1080}
                step={20}
                unit=" px"
                onChange={(value) => {
                  set('width')(value);
                  dirty();
                }}
              />
              <RangeField
                label={s.delay}
                hint={s.delayHint.replace('{fps}', (1000 / settings.delay).toFixed(1))}
                value={settings.delay}
                min={40}
                max={3000}
                step={20}
                unit=" ms"
                onChange={(value) => {
                  set('delay')(value);
                  dirty();
                }}
              />
              <div className="field">
                <label htmlFor="gm-fit">{s.fit}</label>
                <select
                  id="gm-fit"
                  value={settings.fit}
                  onChange={(e) => {
                    set('fit')(e.target.value);
                    dirty();
                  }}
                >
                  {['cover', 'contain'].map((key) => (
                    <option key={key} value={key}>
                      {s.fits[key]}
                    </option>
                  ))}
                </select>
              </div>
              {settings.fit === 'contain' && (
                <HexColorField
                  id="gm-bg"
                  label={s.background}
                  value={settings.background}
                  onChange={(value) => {
                    set('background')(value);
                    dirty();
                  }}
                />
              )}
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={settings.loop}
                  onChange={(e) => {
                    set('loop')(e.target.checked);
                    dirty();
                  }}
                />
                {s.loop}
              </label>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.result}</legend>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={create} disabled={progress !== null || images.length < 2}>
                  <TbMovie aria-hidden="true" />{' '}
                  {progress !== null ? s.working.replace('{done}', progress).replace('{total}', images.length) : s.create}
                </button>
              </div>
              {images.length < 2 && <p className="field-hint">{s.needTwo}</p>}
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              {result && (
                <>
                  <img src={result.url} alt={s.resultAlt} className="gif-result" />
                  <p className="field-hint">{formatBytes(result.blob.size)}</p>
                  <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, 'animation.gif')}>
                    <TbDownload aria-hidden="true" /> {s.download}
                  </button>
                </>
              )}
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="gifencHeic" how={s.how} faq={s.faq} />
    </section>
  );
}
