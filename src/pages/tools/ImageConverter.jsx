import { useCallback, useMemo, useState } from 'react';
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
import ImageBatchList from '../../tools/image/ImageBatchList';
import { FORMATS, INPUT_ACCEPT, bitmapToImageData, encodeImage, flatten } from '../../tools/image/codecs';
import useImageBatch from '../../tools/image/useImageBatch';

const TOOL = tools.find((tool) => tool.id === 'image-converter');

const TARGETS = ['png', 'jpeg', 'webp', 'avif', 'jxl', 'ico', 'bmp'];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
/** AVIF encoder speed: lower is slower and smaller. */
const EFFORT = { fast: 8, balanced: 6, small: 3 };

const DEFAULTS = {
  format: 'webp',
  quality: 82,
  lossless: false,
  effort: 'balanced',
  background: '#ffffff',
  icoSizes: [16, 32, 48, 256],
};

async function convert({ bitmap }, s) {
  const spec = FORMATS[s.format];
  const imageData = bitmapToImageData(bitmap);
  if (!spec.alpha) flatten(imageData, s.background);
  const bytes = await encodeImage(imageData, s.format, {
    quality: s.quality,
    lossless: s.lossless,
    speed: EFFORT[s.effort],
    level: 2,
    icoSizes: s.icoSizes,
  });
  return { bytes, mime: spec.mime, ext: spec.ext, width: imageData.width, height: imageData.height };
}

export default function ImageConverter() {
  const { locale, t } = useI18n();
  const s = t.imageConverter;
  const common = t.imageTools;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [settings, setSettings] = useState(DEFAULTS);
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));
  const spec = FORMATS[settings.format];

  const batch = useImageBatch({
    process: (job) => convert(job, settings),
    settingsKey: JSON.stringify(settings),
    fileName: (item, result) => `${item.name.replace(/\.[^.]+$/, '')}.${result.ext}`,
    invalidMessage: useCallback((name) => common.invalid.replace('{name}', name), [common.invalid]),
  });

  const selected = batch.selected;
  const original = selected ? batch.fileFor(selected.id) : null;
  const selectedResult = selected?.result ?? null;
  // ICO and BMP aren't reliably shown by browsers; preview those as PNG-equivalent via the original.
  const previewable = settings.format !== 'ico';
  const resultBlob = useMemo(
    () => (selectedResult && previewable ? new Blob([selectedResult.bytes], { type: selectedResult.mime }) : null),
    [selectedResult, previewable],
  );

  const toggleIcoSize = (size) =>
    set('icoSizes')(
      settings.icoSizes.includes(size)
        ? settings.icoSizes.filter((s2) => s2 !== size).length
          ? settings.icoSizes.filter((s2) => s2 !== size)
          : settings.icoSizes
        : [...settings.icoSizes, size].sort((a, b) => a - b),
    );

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
          formats={s.inputs}
          busyLabel={batch.loading ? common.list.adding : undefined}
          error={batch.errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            {selected && previewable && (
              <PreviewDock className="img-preview">
                <CompareView before={original} after={resultBlob} aspect={selected.width / selected.height} labels={common.compare} />
              </PreviewDock>
            )}
            <ImageBatchList batch={batch} accept={INPUT_ACCEPT} t={t} zipName={`converted-${spec.ext}.zip`} showSavings={false} />
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              <div className="pdf-tools-grid format-grid" role="radiogroup" aria-label={common.format}>
                {TARGETS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={settings.format === key}
                    className={`pdf-tool-btn${settings.format === key ? ' active' : ''}`}
                    onClick={() => set('format')(key)}
                  >
                    <strong>{FORMATS[key].label}</strong>
                    <span>{s.formatNotes[key]}</span>
                  </button>
                ))}
              </div>

              {spec.lossy && (settings.format === 'jpeg' || !settings.lossless) && (
                <RangeField label={common.quality} value={settings.quality} min={10} max={100} unit="%" onChange={set('quality')} />
              )}
              {(settings.format === 'webp' || settings.format === 'avif' || settings.format === 'jxl') && (
                <label className="check-field">
                  <input type="checkbox" checked={settings.lossless} onChange={(e) => set('lossless')(e.target.checked)} />
                  {s.lossless}
                </label>
              )}
              {settings.format === 'avif' && (
                <div className="field">
                  <label htmlFor="cv-effort">{s.effort}</label>
                  <select id="cv-effort" value={settings.effort} onChange={(e) => set('effort')(e.target.value)}>
                    {Object.keys(EFFORT).map((key) => (
                      <option key={key} value={key}>
                        {s.efforts[key]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {settings.format === 'ico' && (
                <fieldset className="check-group">
                  <legend>{s.icoSizes}</legend>
                  <div className="ico-sizes">
                    {ICO_SIZES.map((size) => (
                      <label key={size} className="check-field">
                        <input type="checkbox" checked={settings.icoSizes.includes(size)} onChange={() => toggleIcoSize(size)} />
                        {size}×{size}
                      </label>
                    ))}
                  </div>
                  <p className="field-hint">{s.icoHint}</p>
                </fieldset>
              )}
              {!spec.alpha && (
                <div className="field field--inline">
                  <label htmlFor="cv-bg">{common.background}</label>
                  <input id="cv-bg" type="color" value={settings.background} onChange={(e) => set('background')(e.target.value)} />
                </div>
              )}
              <p className="field-hint">{s.notes[settings.format]}</p>
              <p className="field-hint">{common.metadataNote}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="jsquash" how={s.how} faq={s.faq} />
    </section>
  );
}
