import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbPhotoPlus, TbPlus, TbTrash } from 'react-icons/tb';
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
import { INPUT_ACCEPT, canvasToBlob, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { FONTS, drawLayers, hitLayer, memeLayers, newLayer } from '../../tools/image/text';
import { loadScriptFont } from '../../tools/pdf/signature';

const TOOL = tools.find((tool) => tool.id === 'text-on-image');

const PREVIEW_MAX = 1100;
const EXPORT_MAX = 8192;
const FORMATS = {
  png: { mime: 'image/png', ext: 'png', lossy: false },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', lossy: true },
  webp: { mime: 'image/webp', ext: 'webp', lossy: true },
};

function paint(canvas, bitmap, layers, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  drawLayers(ctx, canvas.width, canvas.height, layers);
}

export default function TextOnImage() {
  const { locale, t } = useI18n();
  const s = t.textOnImage;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { bitmap, name }
  const [layers, setLayers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [output, setOutput] = useState({ format: 'jpeg', quality: 92 });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fontsReady, setFontsReady] = useState(0);
  const canvasRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    loadScriptFont().then(
      () => setFontsReady(1),
      () => {},
    );
  }, []);

  async function load([file]) {
    if (!file) return;
    if (!isSupportedInput(file)) {
      setError(t.tool.drop.invalid);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const bitmap = await decodeFile(file);
      setImage({ bitmap, name: file.name });
      const start = memeLayers();
      setLayers(start);
      setSelectedId(start[0].id);
    } catch (decodeError) {
      console.error(decodeError);
      setError(t.tool.drop.invalid);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!image) return undefined;
    const frame = requestAnimationFrame(() => {
      if (canvasRef.current) paint(canvasRef.current, image.bitmap, layers, PREVIEW_MAX);
    });
    return () => cancelAnimationFrame(frame);
  }, [image, layers, fontsReady]);

  const selected = layers.find((layer) => layer.id === selectedId) ?? null;
  const update = (patch) => setLayers((current) => current.map((layer) => (layer.id === selectedId ? { ...layer, ...patch } : layer)));
  const set = (key) => (value) => update({ [key]: value });

  function addLayer() {
    const layer = newLayer({ text: s.newText, size: 8 });
    setLayers((current) => [...current, layer]);
    setSelectedId(layer.id);
  }

  function removeLayer() {
    const left = layers.filter((layer) => layer.id !== selectedId);
    setLayers(left);
    setSelectedId(left[left.length - 1]?.id ?? null);
  }

  function point(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  function onPointerDown(event) {
    const canvas = event.currentTarget;
    const p = point(event);
    const id = hitLayer(canvas.getContext('2d'), canvas.width, canvas.height, layers, p.x, p.y);
    if (id == null) return;
    const layer = layers.find((item) => item.id === id);
    setSelectedId(id);
    canvas.setPointerCapture(event.pointerId);
    dragRef.current = { id, dx: layer.x - p.x, dy: layer.y - p.y };
  }

  function onPointerMove(event) {
    const drag = dragRef.current;
    if (!drag) return;
    const p = point(event);
    const x = Math.min(1, Math.max(0, p.x + drag.dx));
    const y = Math.min(1, Math.max(0, p.y + drag.dy));
    setLayers((current) => current.map((layer) => (layer.id === drag.id ? { ...layer, x, y } : layer)));
  }

  async function download() {
    setBusy(true);
    try {
      const format = FORMATS[output.format];
      const canvas = document.createElement('canvas');
      paint(canvas, image.bitmap, layers, EXPORT_MAX);
      let target = canvas;
      if (format.mime === 'image/jpeg') {
        // JPEG has no transparency: put the picture on white.
        target = document.createElement('canvas');
        target.width = canvas.width;
        target.height = canvas.height;
        const ctx = target.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, target.width, target.height);
        ctx.drawImage(canvas, 0, 0);
      }
      const blob = await canvasToBlob(target, format.mime, output.quality / 100);
      saveBlob(blob, `${image.name.replace(/\.[^.]+$/, '')}-text.${format.ext}`);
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
            <PreviewDock>
              <canvas
                ref={canvasRef}
                className="pe-canvas pe-canvas--drag"
                aria-label={s.previewLabel}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (dragRef.current = null)}
                onPointerCancel={() => (dragRef.current = null)}
              />
            </PreviewDock>
            <p className="field-hint">{s.dragHint}</p>
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.layers}</legend>
              <div className="cc-buttons cc-buttons--wide">
                {layers.map((layer, i) => (
                  <button
                    key={layer.id}
                    type="button"
                    className={`cc-btn${layer.id === selectedId ? ' active' : ''}`}
                    onClick={() => setSelectedId(layer.id)}
                  >
                    {layer.text.trim().split('\n')[0].slice(0, 22) || `${s.layer} ${i + 1}`}
                  </button>
                ))}
              </div>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={addLayer}>
                  <TbPlus aria-hidden="true" /> {s.add}
                </button>
                <button type="button" className="social-btn" onClick={removeLayer} disabled={!selected}>
                  <TbTrash aria-hidden="true" /> {s.remove}
                </button>
              </div>
            </fieldset>

            {selected && (
              <fieldset className="panel-group">
                <legend>{s.text}</legend>
                <div className="field">
                  <label htmlFor="toi-text">{s.text}</label>
                  <textarea id="toi-text" rows={2} value={selected.text} onChange={(e) => set('text')(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="toi-font">{s.font}</label>
                  <select id="toi-font" value={selected.font} onChange={(e) => set('font')(e.target.value)}>
                    {Object.keys(FONTS).map((key) => (
                      <option key={key} value={key}>
                        {s.fonts[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <RangeField label={s.size} value={selected.size} min={2} max={30} unit="%" onChange={set('size')} />
                <HexColorField id="toi-color" label={s.color} value={selected.color} onChange={set('color')} />
                <HexColorField id="toi-stroke" label={s.stroke} value={selected.stroke} onChange={set('stroke')} />
                <RangeField label={s.strokeWidth} value={selected.strokeWidth} min={0} max={30} unit="%" onChange={set('strokeWidth')} />
                <RangeField label={s.rotation} value={selected.rotation} min={-180} max={180} step={5} unit="°" onChange={set('rotation')} />
                <RangeField label={s.opacity} value={selected.opacity} min={10} max={100} unit="%" onChange={set('opacity')} />
                {[
                  ['bold', s.bold],
                  ['italic', s.italic],
                  ['upper', s.upper],
                ].map(([key, label]) => (
                  <label key={key} className="check-field">
                    <input type="checkbox" checked={selected[key]} onChange={(e) => set(key)(e.target.checked)} />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}

            <fieldset className="panel-group">
              <legend>{s.save}</legend>
              <div className="field">
                <label htmlFor="toi-format">{t.imageTools.format}</label>
                <select id="toi-format" value={output.format} onChange={(e) => setOutput((current) => ({ ...current, format: e.target.value }))}>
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
