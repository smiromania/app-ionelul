import { useCallback, useEffect, useMemo, useState } from 'react';
import { TbCrop, TbLink, TbLinkOff } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import CompareView from '../../tools/image/CompareView';
import CropEditor from '../../tools/image/CropEditor';
import { centeredRect } from '../../tools/image/crop';
import ImageBatchList from '../../tools/image/ImageBatchList';
import { FORMATS, INPUT_ACCEPT, bitmapToImageData, encodeImage, flatten, resizeImageData, sameFormat } from '../../tools/image/codecs';
import { sharpenImageData } from '../../tools/image/sharpen';
import useImageBatch from '../../tools/image/useImageBatch';

const TOOL = tools.find((tool) => tool.id === 'image-resizer');

/** Common destination sizes, width x height in px. */
const PRESETS = {
  'ig-square': [1080, 1080],
  'ig-portrait': [1080, 1350],
  'ig-story': [1080, 1920],
  'fb-post': [1200, 630],
  'fb-cover': [851, 315],
  'x-post': [1600, 900],
  'x-header': [1500, 500],
  'yt-thumb': [1280, 720],
  'li-post': [1200, 627],
  'li-banner': [1584, 396],
  hd: [1920, 1080],
  '4k': [3840, 2160],
  a4: [2480, 3508],
};
const RATIOS = { free: null, original: 'original', '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5 };
/** hqx is left out: it only does whole-number upscales (2x, 3x, 4x). */
const METHODS = ['lanczos3', 'magicKernelSharp2021', 'mitchell', 'catrom', 'triangle'];
const OUTPUTS = ['same', 'jpeg', 'png', 'webp', 'avif', 'jxl'];

const DEFAULTS = {
  mode: 'pixels', // pixels | percent | preset
  width: 1280,
  height: 720,
  lock: true,
  percent: 50,
  preset: 'ig-square',
  fit: 'cover', // contain | cover | stretch (exact sizes only)
  transparent: false,
  background: '#ffffff',
  noEnlarge: true,
  method: 'lanczos3',
  sharpen: 0, // 0..100
  format: 'same',
  quality: 85,
};

/** Target size and how to get there, for one source size. */
function plan(srcW, srcH, s) {
  const proportional = (scale) => {
    const k = s.noEnlarge ? Math.min(1, scale) : scale;
    return { exact: false, width: Math.max(1, Math.round(srcW * k)), height: Math.max(1, Math.round(srcH * k)) };
  };
  if (s.mode === 'percent') return proportional(s.percent / 100);
  if (s.mode === 'pixels' && s.lock) {
    // Locked: fit inside width x height; a blank side doesn't constrain.
    const w = Number(s.width) || Infinity;
    const h = Number(s.height) || Infinity;
    return proportional(Math.min(w / srcW, h / srcH));
  }
  const [width, height] = s.mode === 'preset' ? PRESETS[s.preset] : [Math.max(1, Number(s.width) || srcW), Math.max(1, Number(s.height) || srcH)];
  return { exact: true, width, height };
}

/** Sub-rectangle of `imageData` as new ImageData. */
function cropImageData(imageData, x, y, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.putImageData(imageData, 0, 0);
  return ctx.getImageData(x, y, w, h);
}

async function resizeOne({ item, bitmap }, s) {
  let format = s.format === 'same' ? sameFormat(item.type) : s.format;
  if (format === 'ico') format = 'png';
  const spec = FORMATS[format];
  const source = bitmapToImageData(bitmap, { crop: item.crop });
  const target = plan(source.width, source.height, s);

  let out;
  if (!target.exact || s.fit === 'stretch') {
    out = await resizeImageData(source, target.width, target.height, s.method);
  } else if (s.fit === 'cover') {
    // Crop the source to the target's proportions (centred), then scale.
    const ratio = target.width / target.height;
    let cw = source.width;
    let ch = Math.round(cw / ratio);
    if (ch > source.height) {
      ch = source.height;
      cw = Math.round(ch * ratio);
    }
    const cropped = cropImageData(source, Math.round((source.width - cw) / 2), Math.round((source.height - ch) / 2), cw, ch);
    out = await resizeImageData(cropped, target.width, target.height, s.method);
  } else {
    // Contain: scale to fit, then centre on the background.
    const k = Math.min(target.width / source.width, target.height / source.height);
    const fitted = await resizeImageData(source, Math.max(1, Math.round(source.width * k)), Math.max(1, Math.round(source.height * k)), s.method);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!s.transparent || !spec.alpha) {
      ctx.fillStyle = s.background;
      ctx.fillRect(0, 0, target.width, target.height);
    }
    const layer = document.createElement('canvas');
    layer.width = fitted.width;
    layer.height = fitted.height;
    layer.getContext('2d').putImageData(fitted, 0, 0);
    ctx.drawImage(layer, Math.round((target.width - fitted.width) / 2), Math.round((target.height - fitted.height) / 2));
    out = ctx.getImageData(0, 0, target.width, target.height);
  }

  sharpenImageData(out, s.sharpen);
  if (!spec.alpha) flatten(out, s.background);
  const bytes = await encodeImage(out, format, { quality: s.quality, level: 2 });
  return { bytes, mime: spec.mime, ext: spec.ext, width: out.width, height: out.height };
}

export default function ImageResizer() {
  const { locale, t } = useI18n();
  const s = t.imageResizer;
  const common = t.imageTools;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [settings, setSettings] = useState(DEFAULTS);
  const [cropping, setCropping] = useState(null); // { id, rect, ratioKey }
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));

  const batch = useImageBatch({
    process: (job) => resizeOne(job, settings),
    settingsKey: JSON.stringify(settings),
    itemKey: (item) => (item.crop ? JSON.stringify(item.crop) : ''),
    fileName: (item, result) => `${item.name.replace(/\.[^.]+$/, '')}-${result.width}x${result.height}.${result.ext}`,
    invalidMessage: useCallback((name) => common.invalid.replace('{name}', name), [common.invalid]),
  });

  const selected = batch.selected;
  const original = selected ? batch.fileFor(selected.id) : null;
  const selectedResult = selected?.result ?? null;
  const resultBlob = useMemo(
    () => (selectedResult ? new Blob([selectedResult.bytes], { type: selectedResult.mime }) : null),
    [selectedResult],
  );
  const isCropping = Boolean(cropping);
  const cropSrc = useMemo(() => (isCropping && original ? URL.createObjectURL(original) : null), [isCropping, original]);
  useEffect(() => () => cropSrc && URL.revokeObjectURL(cropSrc), [cropSrc]);

  const exactSize = settings.mode === 'preset' || (settings.mode === 'pixels' && !settings.lock);
  const outSpec = settings.format === 'same' ? null : FORMATS[settings.format];

  function startCrop() {
    setCropping({ id: selected.id, rect: selected.crop ?? { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }, ratioKey: 'free' });
  }

  function ratioValue(key) {
    const value = RATIOS[key];
    return value === 'original' ? selected.width / selected.height : value;
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {batch.items.length === 0 ? (
        <FileDrop
          onFiles={batch.addFiles}
          accept={INPUT_ACCEPT}
          multiple
          title={t.tool.drop.titleMultiple}
          hint={t.tool.drop.hint}
          formats={common.formats}
          busyLabel={batch.loading ? common.list.adding : undefined}
          error={batch.errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            {selected && cropping?.id === selected.id && cropSrc ? (
              <div className="img-preview">
                <div className="segmented segmented--wrap" role="radiogroup" aria-label={s.cropRatio}>
                  {Object.keys(RATIOS).map((key) => (
                    <label key={key} className={cropping.ratioKey === key ? 'active' : ''}>
                      <input
                        type="radio"
                        name="crop-ratio"
                        checked={cropping.ratioKey === key}
                        onChange={() =>
                          setCropping((current) => ({
                            ...current,
                            ratioKey: key,
                            rect: RATIOS[key] ? centeredRect(ratioValue(key), selected.width, selected.height) : current.rect,
                          }))
                        }
                        className="visually-hidden"
                      />
                      {s.ratios[key] ?? key}
                    </label>
                  ))}
                </div>
                <CropEditor
                  src={cropSrc}
                  imageWidth={selected.width}
                  imageHeight={selected.height}
                  rect={cropping.rect}
                  ratio={ratioValue(cropping.ratioKey)}
                  onChange={(rect) => setCropping((current) => ({ ...current, rect }))}
                  labels={s.cropLabels}
                />
                <div className="tool-actions">
                  <button
                    type="button"
                    className="contact-btn"
                    onClick={() => {
                      batch.setItemFields(selected.id, { crop: cropping.rect });
                      setCropping(null);
                    }}
                  >
                    <TbCrop aria-hidden="true" /> {s.applyCrop}
                  </button>
                  <button
                    type="button"
                    className="social-btn"
                    onClick={() => {
                      batch.setItemFields(selected.id, { crop: null });
                      setCropping(null);
                    }}
                  >
                    {s.removeCrop}
                  </button>
                </div>
              </div>
            ) : (
              selected && (
                <PreviewDock className="img-preview">
                  <CompareView before={original} after={resultBlob} aspect={selected.width / selected.height} labels={common.compare} />
                  <button type="button" className="social-btn" onClick={startCrop}>
                    <TbCrop aria-hidden="true" /> {selected.crop ? s.editCrop : s.crop}
                  </button>
                </PreviewDock>
              )
            )}
            <ImageBatchList batch={batch} accept={INPUT_ACCEPT} t={t} zipName="resized-images.zip" />
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.by}>
                {['pixels', 'percent', 'preset'].map((mode) => (
                  <label key={mode} className={settings.mode === mode ? 'active' : ''}>
                    <input
                      type="radio"
                      name="rs-mode"
                      checked={settings.mode === mode}
                      onChange={() => set('mode')(mode)}
                      className="visually-hidden"
                    />
                    {s.modes[mode]}
                  </label>
                ))}
              </div>

              {settings.mode === 'pixels' && (
                <>
                  <div className="dims-row">
                    <div className="field">
                      <label htmlFor="rs-w">{s.width}</label>
                      <input id="rs-w" type="number" min={1} value={settings.width} onChange={(e) => set('width')(e.target.value)} />
                    </div>
                    <button
                      type="button"
                      className={`icon-btn${settings.lock ? ' icon-btn--on' : ''}`}
                      aria-pressed={settings.lock}
                      title={s.lock}
                      onClick={() => set('lock')(!settings.lock)}
                    >
                      {settings.lock ? <TbLink aria-hidden="true" /> : <TbLinkOff aria-hidden="true" />}
                      <span className="visually-hidden">{s.lock}</span>
                    </button>
                    <div className="field">
                      <label htmlFor="rs-h">{s.height}</label>
                      <input id="rs-h" type="number" min={1} value={settings.height} onChange={(e) => set('height')(e.target.value)} />
                    </div>
                  </div>
                  <p className="field-hint">{settings.lock ? s.lockedHint : s.exactHint}</p>
                </>
              )}
              {settings.mode === 'percent' && (
                <RangeField label={s.percent} value={settings.percent} min={5} max={400} step={5} unit="%" onChange={set('percent')} />
              )}
              {settings.mode === 'preset' && (
                <div className="field">
                  <label htmlFor="rs-preset">{s.preset}</label>
                  <select id="rs-preset" value={settings.preset} onChange={(e) => set('preset')(e.target.value)}>
                    {Object.entries(PRESETS).map(([key, [w, h]]) => (
                      <option key={key} value={key}>
                        {s.presets[key]} ({w}×{h})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {exactSize && (
                <div className="field">
                  <label htmlFor="rs-fit">{s.fit}</label>
                  <select id="rs-fit" value={settings.fit} onChange={(e) => set('fit')(e.target.value)}>
                    {['cover', 'contain', 'stretch'].map((fit) => (
                      <option key={fit} value={fit}>
                        {s.fits[fit]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {exactSize && settings.fit === 'contain' && (
                <>
                  <label className="check-field">
                    <input type="checkbox" checked={settings.transparent} onChange={(e) => set('transparent')(e.target.checked)} />
                    {s.transparentPadding}
                  </label>
                  {!settings.transparent && (
                    <div className="field field--inline">
                      <label htmlFor="rs-bg">{common.background}</label>
                      <input id="rs-bg" type="color" value={settings.background} onChange={(e) => set('background')(e.target.value)} />
                    </div>
                  )}
                </>
              )}
              {!exactSize && (
                <label className="check-field">
                  <input type="checkbox" checked={settings.noEnlarge} onChange={(e) => set('noEnlarge')(e.target.checked)} />
                  {s.noEnlarge}
                </label>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{common.output}</legend>
              <div className="field">
                <label htmlFor="rs-format">{common.format}</label>
                <select id="rs-format" value={settings.format} onChange={(e) => set('format')(e.target.value)}>
                  {OUTPUTS.map((key) => (
                    <option key={key} value={key}>
                      {key === 'same' ? common.sameFormat : FORMATS[key].label}
                    </option>
                  ))}
                </select>
              </div>
              {(!outSpec || outSpec.lossy) && (
                <RangeField label={common.quality} value={settings.quality} min={10} max={100} unit="%" onChange={set('quality')} />
              )}
              {outSpec && !outSpec.alpha && (
                <div className="field field--inline">
                  <label htmlFor="rs-bg2">{common.background}</label>
                  <input id="rs-bg2" type="color" value={settings.background} onChange={(e) => set('background')(e.target.value)} />
                </div>
              )}
              <div className="field">
                <label htmlFor="rs-method">{s.method}</label>
                <select id="rs-method" value={settings.method} onChange={(e) => set('method')(e.target.value)}>
                  {METHODS.map((method) => (
                    <option key={method} value={method}>
                      {s.methods[method]}
                    </option>
                  ))}
                </select>
              </div>
              <RangeField label={common.sharpen} hint={common.sharpenHint} value={settings.sharpen} min={0} max={100} onChange={set('sharpen')} />
              <p className="field-hint">{common.metadataNote}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="jsquash" how={s.how} faq={s.faq} />
    </section>
  );
}
