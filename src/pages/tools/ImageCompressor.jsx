import { useCallback, useMemo, useState } from 'react';
import FileDrop from '../../components/tool/FileDrop';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolHeader from '../../components/tool/ToolHeader';
import ToolFooter from '../../components/tool/ToolFooter';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import CompareView from '../../tools/image/CompareView';
import ImageBatchList from '../../tools/image/ImageBatchList';
import { FORMATS, INPUT_ACCEPT, bitmapToImageData, encodeImage, resizeImageData, sameFormat } from '../../tools/image/codecs';
import useImageBatch from '../../tools/image/useImageBatch';

const TOOL = tools.find((tool) => tool.id === 'image-compressor');

const OUTPUTS = ['same', 'jpeg', 'webp', 'avif', 'jxl', 'png'];
const MAX_SIZES = [0, 3840, 2560, 1920, 1280, 1024];
/** Quality search for "under N kB": range and number of halvings. */
const SEARCH = { min: 5, max: 95, steps: 7 };

const DEFAULTS = {
  format: 'same',
  quality: 75,
  mode: 'quality', // quality | target
  targetKb: 200,
  maxSize: 0,
  background: '#ffffff',
  neverLarger: true,
};

/** Bitmap -> encoded image under the settings; returns the bytes and what was used. */
async function compress({ item, bitmap, file }, settings) {
  let format = settings.format === 'same' ? sameFormat(item.type) : settings.format;
  if (format === 'bmp' || format === 'ico') format = 'png';
  const spec = FORMATS[format];

  let imageData = bitmapToImageData(bitmap, { background: spec.alpha ? null : settings.background });
  if (settings.maxSize && Math.max(imageData.width, imageData.height) > settings.maxSize) {
    const scale = settings.maxSize / Math.max(imageData.width, imageData.height);
    imageData = await resizeImageData(imageData, Math.round(imageData.width * scale), Math.round(imageData.height * scale));
  }

  let bytes;
  let quality = null;
  let overTarget = false;
  if (!spec.lossy) {
    bytes = await encodeImage(imageData, format, { level: 3 });
  } else if (settings.mode === 'target') {
    // Binary search for the highest quality that fits under the target.
    const limit = settings.targetKb * 1024;
    let low = SEARCH.min;
    let high = SEARCH.max;
    let best = null;
    for (let i = 0; i < SEARCH.steps && low <= high; i++) {
      const q = Math.round((low + high) / 2);
      const attempt = await encodeImage(imageData, format, { quality: q });
      if (attempt.length <= limit) {
        best = { bytes: attempt, quality: q };
        low = q + 1;
      } else {
        high = q - 1;
      }
    }
    if (!best) {
      best = { bytes: await encodeImage(imageData, format, { quality: SEARCH.min }), quality: SEARCH.min };
      overTarget = best.bytes.length > limit;
    }
    ({ bytes, quality } = best);
  } else {
    quality = settings.quality;
    bytes = await encodeImage(imageData, format, { quality });
  }

  // Re-encoding an already optimized file can make it bigger: keep the original then.
  const sameType = spec.mime === item.type && imageData.width === item.width && imageData.height === item.height;
  if (settings.neverLarger && sameType && bytes.length >= item.size) {
    return {
      bytes: new Uint8Array(await file.arrayBuffer()),
      mime: spec.mime,
      ext: spec.ext,
      width: item.width,
      height: item.height,
      kept: true,
    };
  }
  return { bytes, mime: spec.mime, ext: spec.ext, width: imageData.width, height: imageData.height, quality, overTarget };
}

export default function ImageCompressor() {
  const { locale, t } = useI18n();
  const s = t.imageCompressor;
  const common = t.imageTools;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [settings, setSettings] = useState(DEFAULTS);
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));

  const settingsKey = JSON.stringify(settings);
  const batch = useImageBatch({
    process: (job) => compress(job, settings),
    settingsKey,
    fileName: (item, result) => `${item.name.replace(/\.[^.]+$/, '')}-min.${result.ext}`,
    invalidMessage: useCallback((name) => common.invalid.replace('{name}', name), [common.invalid]),
  });

  const selected = batch.selected;
  const original = selected ? batch.fileFor(selected.id) : null;
  const selectedResult = selected?.result ?? null;
  const resultBlob = useMemo(
    () => (selectedResult ? new Blob([selectedResult.bytes], { type: selectedResult.mime }) : null),
    [selectedResult],
  );
  const outFormat = settings.format === 'same' ? null : FORMATS[settings.format];
  const lossy = !outFormat || outFormat.lossy;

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
            {selected && (
              <PreviewDock className="img-preview">
                <CompareView before={original} after={resultBlob} aspect={selected.width / selected.height} labels={common.compare} />
                {selected.result?.kept && <p className="field-hint">{s.kept}</p>}
                {selected.result?.overTarget && <p className="field-hint">{s.overTarget}</p>}
                {selected.result?.quality != null && settings.mode === 'target' && (
                  <p className="field-hint">{s.usedQuality.replace('{q}', selected.result.quality)}</p>
                )}
              </PreviewDock>
            )}
            <ImageBatchList batch={batch} accept={INPUT_ACCEPT} t={t} zipName="compressed-images.zip" />
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              <div className="field">
                <label htmlFor="cmp-format">{common.format}</label>
                <select id="cmp-format" value={settings.format} onChange={(e) => set('format')(e.target.value)}>
                  {OUTPUTS.map((key) => (
                    <option key={key} value={key}>
                      {key === 'same' ? common.sameFormat : FORMATS[key].label}
                    </option>
                  ))}
                </select>
                <small className="field-hint">{s.formatHint}</small>
              </div>

              {lossy && (
                <>
                  <div className="segmented" role="radiogroup" aria-label={s.mode}>
                    {['quality', 'target'].map((mode) => (
                      <label key={mode} className={settings.mode === mode ? 'active' : ''}>
                        <input
                          type="radio"
                          name="cmp-mode"
                          value={mode}
                          checked={settings.mode === mode}
                          onChange={() => set('mode')(mode)}
                          className="visually-hidden"
                        />
                        {s[mode]}
                      </label>
                    ))}
                  </div>
                  {settings.mode === 'quality' ? (
                    <RangeField
                      label={common.quality}
                      hint={s.qualityHint}
                      value={settings.quality}
                      min={10}
                      max={100}
                      unit="%"
                      onChange={set('quality')}
                    />
                  ) : (
                    <div className="field">
                      <label htmlFor="cmp-target">{s.targetLabel}</label>
                      <input
                        id="cmp-target"
                        type="number"
                        min={5}
                        step={10}
                        value={settings.targetKb}
                        onChange={(e) => set('targetKb')(Math.max(5, Number(e.target.value) || 5))}
                      />
                      <small className="field-hint">{s.targetHint}</small>
                    </div>
                  )}
                </>
              )}
              {settings.format === 'png' && <p className="field-hint">{s.pngHint}</p>}

              <div className="field">
                <label htmlFor="cmp-max">{s.maxSize}</label>
                <select id="cmp-max" value={settings.maxSize} onChange={(e) => set('maxSize')(Number(e.target.value))}>
                  {MAX_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size ? `${size} px` : s.noResize}
                    </option>
                  ))}
                </select>
              </div>

              {outFormat && !outFormat.alpha && (
                <div className="field field--inline">
                  <label htmlFor="cmp-bg">{common.background}</label>
                  <input id="cmp-bg" type="color" value={settings.background} onChange={(e) => set('background')(e.target.value)} />
                </div>
              )}

              <label className="check-field">
                <input type="checkbox" checked={settings.neverLarger} onChange={(e) => set('neverLarger')(e.target.checked)} />
                {s.neverLarger}
              </label>
              <p className="field-hint">{common.metadataNote}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="jsquash" how={s.how} faq={s.faq} />
    </section>
  );
}
