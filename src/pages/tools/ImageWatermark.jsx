import { useCallback, useMemo, useState } from 'react';
import HexColorField from '../../components/tool/HexColorField';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import { toBrowserImage } from '../../components/tool/heic';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import CompareView from '../../tools/image/CompareView';
import ImageBatchList from '../../tools/image/ImageBatchList';
import { INPUT_ACCEPT, releaseCanvas } from '../../tools/image/codecs';
import useImageBatch from '../../tools/image/useImageBatch';
import { DEFAULT_WATERMARK, POSITIONS, buildMark, drawWatermark } from '../../tools/image/watermark';

const TOOL = tools.find((tool) => tool.id === 'image-watermark');

const OUTPUTS = {
  same: null,
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' },
};
const FONTS = ['sans-serif', 'serif', 'monospace', 'cursive'];

const canvasBlob = (canvas, mime, quality) =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), mime, quality));

async function stamp({ bitmap, file }, s, output, logo) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  const target = OUTPUTS[output.format] ?? (file.type === 'image/png' || file.type === 'image/webp' ? { mime: file.type, ext: file.type === 'image/png' ? 'png' : 'webp' } : OUTPUTS.jpeg);
  if (target.mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  drawWatermark(ctx, canvas.width, canvas.height, s, buildMark(s, logo, Math.min(canvas.width, canvas.height)));
  const blob = await canvasBlob(canvas, target.mime, output.quality / 100);
  const { width, height } = canvas;
  releaseCanvas(canvas);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: target.mime, ext: target.ext, width, height };
}

export default function ImageWatermark() {
  const { locale, t } = useI18n();
  const s = t.watermark;
  const common = t.imageTools;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [settings, setSettings] = useState(DEFAULT_WATERMARK);
  const [output, setOutput] = useState({ format: 'same', quality: 90 });
  const [logo, setLogo] = useState(null); // { bitmap, id }
  const [logoError, setLogoError] = useState(false);
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));

  const batch = useImageBatch({
    process: (job) => stamp(job, settings, output, logo?.bitmap ?? null),
    settingsKey: JSON.stringify({ settings, output, logo: logo?.id ?? null }),
    fileName: (item, result) => `${item.name.replace(/\.[^.]+$/, '')}-watermark.${result.ext}`,
    invalidMessage: useCallback((name) => common.invalid.replace('{name}', name), [common.invalid]),
  });

  const selected = batch.selected;
  const original = selected ? batch.fileFor(selected.id) : null;
  const selectedResult = selected?.result ?? null;
  const resultBlob = useMemo(() => (selectedResult ? new Blob([selectedResult.bytes], { type: selectedResult.mime }) : null), [selectedResult]);

  async function pickLogo(file) {
    if (!file) return;
    setLogoError(false);
    try {
      setLogo({ bitmap: await createImageBitmap(await toBrowserImage(file)), id: Date.now() });
    } catch {
      setLogoError(true);
    }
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
            {selected && (
              <div className="img-preview">
                <CompareView before={original} after={resultBlob} aspect={selected.width / selected.height} labels={common.compare} />
              </div>
            )}
            <ImageBatchList batch={batch} accept={INPUT_ACCEPT} t={t} zipName="watermarked.zip" showSavings={false} />
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.heading}>
                {['text', 'image'].map((mode) => (
                  <label key={mode} className={settings.mode === mode ? 'active' : ''}>
                    <input
                      type="radio"
                      name="wm-mode"
                      className="visually-hidden"
                      checked={settings.mode === mode}
                      onChange={() => set('mode')(mode)}
                    />
                    {s.modes[mode]}
                  </label>
                ))}
              </div>

              {settings.mode === 'text' ? (
                <>
                  <div className="field">
                    <label htmlFor="wm-text">{s.text}</label>
                    <textarea id="wm-text" rows={2} value={settings.text} onChange={(e) => set('text')(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="wm-font">{s.font}</label>
                    <select id="wm-font" value={settings.font} onChange={(e) => set('font')(e.target.value)}>
                      {FONTS.map((font) => (
                        <option key={font} value={font}>
                          {s.fonts[font]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <HexColorField id="wm-color" label={s.color} value={settings.color} onChange={set('color')} />
                  <label className="check-field">
                    <input type="checkbox" checked={settings.bold} onChange={(e) => set('bold')(e.target.checked)} />
                    {s.bold}
                  </label>
                  <label className="check-field">
                    <input type="checkbox" checked={settings.shadow} onChange={(e) => set('shadow')(e.target.checked)} />
                    {s.shadow}
                  </label>
                </>
              ) : (
                <div className="field">
                  <label htmlFor="wm-logo">{s.logo}</label>
                  <input
                    id="wm-logo"
                    type="file"
                    accept="image/*"
                    onChange={(event) => {
                      pickLogo(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                  <small className="field-hint">{s.logoHint}</small>
                  {logoError && (
                    <small className="field-hint" role="alert">
                      {s.logoError}
                    </small>
                  )}
                </div>
              )}

              <RangeField label={s.size} value={settings.size} min={2} max={40} unit="%" onChange={set('size')} />
              <RangeField label={s.opacity} value={settings.opacity} min={5} max={100} unit="%" onChange={set('opacity')} />
              <RangeField label={s.rotation} value={settings.rotation} min={-90} max={90} step={5} unit="°" onChange={set('rotation')} />

              <label className="check-field">
                <input type="checkbox" checked={settings.tile} onChange={(e) => set('tile')(e.target.checked)} />
                {s.tile}
              </label>
              {settings.tile ? (
                <RangeField label={s.gap} value={settings.gap} min={0} max={400} step={10} unit="%" onChange={set('gap')} />
              ) : (
                <>
                  <div className="wm-grid" role="radiogroup" aria-label={s.position}>
                    {POSITIONS.map((position) => (
                      <button
                        key={position}
                        type="button"
                        role="radio"
                        aria-checked={settings.position === position}
                        aria-label={s.positions[position]}
                        title={s.positions[position]}
                        className={`wm-grid__cell${settings.position === position ? ' active' : ''}`}
                        onClick={() => set('position')(position)}
                      />
                    ))}
                  </div>
                  <RangeField label={s.margin} value={settings.margin} min={0} max={20} unit="%" onChange={set('margin')} />
                </>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{common.output}</legend>
              <div className="field">
                <label htmlFor="wm-format">{common.format}</label>
                <select id="wm-format" value={output.format} onChange={(e) => setOutput((current) => ({ ...current, format: e.target.value }))}>
                  {Object.keys(OUTPUTS).map((key) => (
                    <option key={key} value={key}>
                      {key === 'same' ? common.sameFormat : OUTPUTS[key].ext.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <RangeField label={common.quality} value={output.quality} min={40} max={100} unit="%" onChange={(quality) => setOutput((current) => ({ ...current, quality }))} />
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="heic" how={s.how} faq={s.faq} />
    </section>
  );
}
