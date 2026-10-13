import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TbArrowBackUp,
  TbCrop,
  TbDownload,
  TbFlipHorizontal,
  TbFlipVertical,
  TbPhotoPlus,
  TbRotate,
  TbRotateClockwise,
} from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import CropEditor from '../../tools/image/CropEditor';
import { INPUT_ACCEPT, canvasToBlob, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { centeredRect } from '../../tools/image/crop';
import { DEFAULT_EDIT, FILTERS, isUnchanged, renderEdit, renderUncropped, rotatedSize } from '../../tools/image/edit';

const TOOL = tools.find((tool) => tool.id === 'photo-editor');

const PREVIEW_MAX = 1100;
/** Full-size exports above this many pixels would need too much canvas memory. */
const EXPORT_MAX = 8192;
const RATIOS = { free: null, '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '3:4': 3 / 4, '9:16': 9 / 16 };
const ADJUSTMENTS = ['brightness', 'contrast', 'saturation', 'warmth', 'fade', 'vignette', 'sharpen'];
const FORMATS = {
  png: { mime: 'image/png', ext: 'png', lossy: false },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', lossy: true },
  webp: { mime: 'image/webp', ext: 'webp', lossy: true },
};


export default function PhotoEditor() {
  const { locale, t } = useI18n();
  const s = t.photoEditor;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { bitmap, name }
  const [edit, setEdit] = useState(DEFAULT_EDIT);
  const [history, setHistory] = useState([]);
  const [cropping, setCropping] = useState(null); // { rect, ratioKey }
  const [output, setOutput] = useState({ format: 'jpeg', quality: 90 });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef(null);
  const lastGroup = useRef(null);

  async function load([file]) {
    if (!file) return;
    if (!isSupportedInput(file)) {
      setError(t.tool.drop.invalid);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      setImage({ bitmap: await decodeFile(file), name: file.name });
      setEdit(DEFAULT_EDIT);
      setHistory([]);
      setCropping(null);
    } catch (decodeError) {
      console.error(decodeError);
      setError(t.tool.drop.invalid);
    } finally {
      setBusy(false);
    }
  }

  /** Changes the edit and remembers the previous one for Undo; repeated changes with the same `group` (a slider drag) share one step. */
  function change(patch, group = null) {
    if (!group || lastGroup.current !== group) setHistory((past) => [...past.slice(-29), edit]);
    lastGroup.current = group;
    setEdit((current) => ({ ...current, ...patch }));
  }

  function undo() {
    if (!history.length) return;
    lastGroup.current = null;
    setEdit(history[history.length - 1]);
    setHistory((past) => past.slice(0, -1));
  }

  const turn = (delta) => change({ turns: (edit.turns + delta + 4) % 4, crop: null });

  // Redraw the preview whenever the edit changes, at most once per frame.
  useEffect(() => {
    if (!image || cropping) return undefined;
    const frame = requestAnimationFrame(() => {
      const result = renderEdit(image.bitmap, edit, PREVIEW_MAX);
      const target = canvasRef.current;
      if (!target) return;
      target.width = result.width;
      target.height = result.height;
      target.getContext('2d').drawImage(result, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [image, edit, cropping]);

  const cropSrc = useMemo(() => {
    if (!image || !cropping) return null;
    return renderUncropped(image.bitmap, edit, PREVIEW_MAX).toDataURL('image/jpeg', 0.85);
  }, [image, edit, cropping]);

  const rotated = image ? rotatedSize(image.bitmap.width, image.bitmap.height, edit.turns) : null;

  function startCrop() {
    setCropping({ rect: edit.crop ?? centeredRect(null, rotated.width, rotated.height), ratioKey: 'free' });
  }

  function chooseRatio(ratioKey) {
    const ratio = RATIOS[ratioKey];
    setCropping({ ratioKey, rect: ratio ? centeredRect(ratio, rotated.width, rotated.height) : cropping.rect });
  }

  async function download() {
    setBusy(true);
    try {
      const format = FORMATS[output.format];
      const canvas = renderEdit(image.bitmap, edit, EXPORT_MAX);
      if (format.mime === 'image/jpeg') {
        // JPEG has no transparency: put the picture on white.
        const flat = document.createElement('canvas');
        flat.width = canvas.width;
        flat.height = canvas.height;
        const ctx = flat.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, flat.width, flat.height);
        ctx.drawImage(canvas, 0, 0);
        saveBlob(await canvasToBlob(flat, format.mime, output.quality / 100), `${image.name.replace(/\.[^.]+$/, '')}-edited.${format.ext}`);
      } else {
        saveBlob(await canvasToBlob(canvas, format.mime, output.quality / 100), `${image.name.replace(/\.[^.]+$/, '')}-edited.${format.ext}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!image ? (
        <FileDrop
          onFiles={load}
          accept={INPUT_ACCEPT}
          title={t.tool.drop.title}
          hint={t.tool.drop.hint}
          formats={t.imageTools.formats}
          icon={TbPhotoPlus}
          busyLabel={busy ? t.imageTools.list.adding : undefined}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {cropping ? (
              <>
                <div className="segmented segmented--wrap" role="radiogroup" aria-label={s.crop.ratio}>
                  {Object.keys(RATIOS).map((key) => (
                    <label key={key} className={cropping.ratioKey === key ? 'active' : ''}>
                      <input
                        type="radio"
                        name="pe-ratio"
                        className="visually-hidden"
                        checked={cropping.ratioKey === key}
                        onChange={() => chooseRatio(key)}
                      />
                      {key === 'free' ? s.crop.free : key}
                    </label>
                  ))}
                </div>
                <CropEditor
                  src={cropSrc}
                  imageWidth={rotated.width}
                  imageHeight={rotated.height}
                  rect={cropping.rect}
                  ratio={RATIOS[cropping.ratioKey]}
                  onChange={(rect) => setCropping((current) => ({ ...current, rect }))}
                  labels={s.crop.labels}
                />
                <div className="tool-actions">
                  <button
                    type="button"
                    className="contact-btn"
                    onClick={() => {
                      change({ crop: cropping.rect });
                      setCropping(null);
                    }}
                  >
                    {s.crop.apply}
                  </button>
                  <button type="button" className="social-btn" onClick={() => setCropping(null)}>
                    {s.crop.cancel}
                  </button>
                </div>
              </>
            ) : (
              <PreviewDock>
                <canvas ref={canvasRef} className="pe-canvas" aria-label={s.previewLabel} />
              </PreviewDock>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.transform}</legend>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => turn(-1)} title={s.rotateLeft}>
                  <TbRotate aria-hidden="true" />
                  <span className="visually-hidden">{s.rotateLeft}</span>
                </button>
                <button type="button" className="social-btn" onClick={() => turn(1)} title={s.rotateRight}>
                  <TbRotateClockwise aria-hidden="true" />
                  <span className="visually-hidden">{s.rotateRight}</span>
                </button>
                <button type="button" className="social-btn" onClick={() => change({ flipX: !edit.flipX })} title={s.flipX}>
                  <TbFlipHorizontal aria-hidden="true" />
                  <span className="visually-hidden">{s.flipX}</span>
                </button>
                <button type="button" className="social-btn" onClick={() => change({ flipY: !edit.flipY })} title={s.flipY}>
                  <TbFlipVertical aria-hidden="true" />
                  <span className="visually-hidden">{s.flipY}</span>
                </button>
                <button type="button" className="social-btn" onClick={startCrop} disabled={Boolean(cropping)}>
                  <TbCrop aria-hidden="true" /> {s.crop.button}
                </button>
              </div>
              {edit.crop && (
                <button type="button" className="text-btn" onClick={() => change({ crop: null })}>
                  {s.crop.remove}
                </button>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.filters.heading}</legend>
              <div className="cc-buttons">
                {FILTERS.map((key) => (
                  <button key={key} type="button" className={`cc-btn${edit.filter === key ? ' active' : ''}`} onClick={() => change({ filter: key })}>
                    {s.filters[key]}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.adjust.heading}</legend>
              {ADJUSTMENTS.map((key) => (
                <RangeField
                  key={key}
                  label={key === 'sharpen' ? t.imageTools.sharpen : s.adjust[key]}
                  value={edit[key]}
                  min={['fade', 'vignette', 'sharpen'].includes(key) ? 0 : -100}
                  max={100}
                  onChange={(value) => change({ [key]: value }, key)}
                />
              ))}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.save}</legend>
              <div className="field-row field-row--tight">
                <div className="field">
                  <label htmlFor="pe-format">{t.imageTools.format}</label>
                  <select id="pe-format" value={output.format} onChange={(e) => setOutput((current) => ({ ...current, format: e.target.value }))}>
                    {Object.entries(FORMATS).map(([key, { ext }]) => (
                      <option key={key} value={key}>
                        {ext.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {FORMATS[output.format].lossy && (
                <RangeField label={t.imageTools.quality} value={output.quality} min={40} max={100} unit="%" onChange={(quality) => setOutput((current) => ({ ...current, quality }))} />
              )}
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={busy}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
                <button type="button" className="social-btn" onClick={undo} disabled={!history.length}>
                  <TbArrowBackUp aria-hidden="true" /> {s.undo}
                </button>
                <button
                  type="button"
                  className="text-btn"
                  disabled={isUnchanged(edit)}
                  onClick={() => {
                    setHistory((past) => [...past.slice(-29), edit]);
                    setEdit(DEFAULT_EDIT);
                  }}
                >
                  {s.reset}
                </button>
                <label className="social-btn">
                  <TbPhotoPlus aria-hidden="true" /> {s.another}
                  <input
                    type="file"
                    accept={INPUT_ACCEPT}
                    className="visually-hidden"
                    onChange={(event) => {
                      load([...event.target.files]);
                      event.target.value = '';
                    }}
                  />
                </label>
              </div>
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="heic" how={s.how} faq={s.faq} />
    </section>
  );
}
