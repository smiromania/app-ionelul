import { useEffect, useRef, useState } from 'react';
import { TbArrowDown, TbArrowUp, TbDownload, TbPhotoPlus, TbTrash, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import HexColorField from '../../components/tool/HexColorField';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { INPUT_ACCEPT, canvasToBlob, decodeFileShrunk, isSupportedInput, releaseCanvas, saveBlob } from '../../tools/image/codecs';
import { DEFAULT_COLLAGE, LAYOUTS, SHAPES, renderCollage } from '../../tools/image/collage';
import { yieldToMain } from '../../tools/yieldToMain';

/** The largest collage is A4 at 300 dpi (3508 px), so more source pixels only cost memory. */
const MAX_SHORT_SIDE = 3508;

const TOOL = tools.find((tool) => tool.id === 'collage-maker');

const MAX_IMAGES = 12;
const PREVIEW_LONG = 900;
const FORMATS = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg', lossy: true },
  png: { mime: 'image/png', ext: 'png', lossy: false },
  webp: { mime: 'image/webp', ext: 'webp', lossy: true },
};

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

export default function CollageMaker() {
  const { locale, t } = useI18n();
  const s = t.collage;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [images, setImages] = useState([]); // { id, name, file, bitmap (preview size), thumb }
  const [settings, setSettings] = useState(DEFAULT_COLLAGE);
  const [output, setOutput] = useState({ format: 'jpeg', quality: 92 });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef(null);
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));

  async function add(files) {
    setError(null);
    setBusy(true);
    const added = [];
    let failed = false;
    for (const file of files) {
      await yieldToMain();
      if (images.length + added.length >= MAX_IMAGES) break;
      if (!isSupportedInput(file)) {
        failed = true;
        continue;
      }
      try {
        const bitmap = await decodeFileShrunk(file, PREVIEW_LONG);
        added.push({ id: nextId++, name: file.name, file, bitmap, thumb: thumbnail(bitmap) });
      } catch (decodeError) {
        console.error(decodeError);
        failed = true;
      }
    }
    setImages((current) => [...current, ...added]);
    if (failed) setError(t.tool.drop.invalid);
    setBusy(false);
  }

  useEffect(() => {
    if (!images.length) return undefined;
    let cancelled = false;
    const frame = requestAnimationFrame(async () => {
      const result = await renderCollage(
        images.map((image) => image.bitmap),
        settings,
        PREVIEW_LONG,
      );
      const target = canvasRef.current;
      if (!cancelled && target) {
        target.width = result.width;
        target.height = result.height;
        target.getContext('2d').drawImage(result, 0, 0);
      }
      releaseCanvas(result);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [images, settings]);

  function move(index, delta) {
    setImages((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
  }

  async function download() {
    setBusy(true);
    try {
      const format = FORMATS[output.format];
      // Previews are small: each photo is decoded again from its file, one at a time.
      const canvas = await renderCollage(
        images.map((image) => image.file),
        settings,
        SHAPES[settings.shape].long,
        (file) => decodeFileShrunk(file, MAX_SHORT_SIDE),
      );
      const blob = await canvasToBlob(canvas, format.mime, output.quality / 100);
      releaseCanvas(canvas);
      saveBlob(blob, `collage.${format.ext}`);
    } finally {
      setBusy(false);
    }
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
          hint={s.dropHint.replace('{max}', MAX_IMAGES)}
          formats={t.imageTools.formats}
          icon={TbPhotoPlus}
          busyLabel={busy ? t.imageTools.list.adding : undefined}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <PreviewDock>
              <canvas ref={canvasRef} className="pe-canvas" aria-label={s.previewLabel} />
            </PreviewDock>
            <ul className="collage-list">
              {images.map((image, i) => (
                <li key={image.id} className="collage-list__item">
                  <img src={image.thumb} alt="" />
                  <span className="collage-list__name">{image.name}</span>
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
                    onClick={() => setImages((current) => current.filter((item) => item.id !== image.id))}
                    title={s.remove}
                  >
                    <TbX aria-hidden="true" />
                    <span className="visually-hidden">{s.remove}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="tool-actions">
              <label className="social-btn" aria-busy={busy}>
                <TbPhotoPlus aria-hidden="true" /> {s.add}
                <input
                  type="file"
                  accept={INPUT_ACCEPT}
                  multiple
                  disabled={busy || images.length >= MAX_IMAGES}
                  className="visually-hidden"
                  onChange={(event) => {
                    add([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
              <button type="button" className="text-btn" onClick={() => setImages([])}>
                <TbTrash aria-hidden="true" /> {s.clear}
              </button>
            </div>
            {error && (
              <p className="form-status form-status--error" role="alert">
                {error}
              </p>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.layout}</legend>
              <div className="cc-buttons cc-buttons--wide">
                {LAYOUTS.map((key) => (
                  <button key={key} type="button" className={`cc-btn${settings.layout === key ? ' active' : ''}`} onClick={() => set('layout')(key)}>
                    {s.layouts[key]}
                  </button>
                ))}
              </div>
              <div className="field">
                <label htmlFor="cl-shape">{s.shape}</label>
                <select id="cl-shape" value={settings.shape} onChange={(e) => set('shape')(e.target.value)}>
                  {Object.keys(SHAPES).map((key) => (
                    <option key={key} value={key}>
                      {s.shapes[key]}
                    </option>
                  ))}
                </select>
              </div>
              <RangeField label={s.gap} value={settings.gap} min={0} max={10} step={0.5} unit="%" onChange={set('gap')} />
              <RangeField label={s.radius} value={settings.radius} min={0} max={20} step={0.5} unit="%" onChange={set('radius')} />
              <HexColorField id="cl-bg" label={s.background} value={settings.background} onChange={set('background')} />
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.save}</legend>
              <div className="field">
                <label htmlFor="cl-format">{t.imageTools.format}</label>
                <select id="cl-format" value={output.format} onChange={(e) => setOutput((current) => ({ ...current, format: e.target.value }))}>
                  {Object.entries(FORMATS).map(([key, { ext }]) => (
                    <option key={key} value={key}>
                      {ext.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              {FORMATS[output.format].lossy && (
                <RangeField label={t.imageTools.quality} value={output.quality} min={40} max={100} unit="%" onChange={(quality) => setOutput((current) => ({ ...current, quality }))} />
              )}
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={busy}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
              </div>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="heic" how={s.how} faq={s.faq} />
    </section>
  );
}
