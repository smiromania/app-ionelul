import { useEffect, useRef, useState } from 'react';
import { TbCopy, TbDownload, TbPhotoPlus, TbPlus, TbTrash } from 'react-icons/tb';
import AiJob from '../../components/tool/AiJob';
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
import { DEFAULT_EDGES, rasterize, refineAlpha, release, resizeMask } from '../../tools/background-remover/compose';
import { blurCanvas } from '../../tools/image/blur';
import { INPUT_ACCEPT, canvasToBlob, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { FONTS, drawLayers, hitLayer, newLayer } from '../../tools/image/text';
import { loadScriptFont } from '../../tools/pdf/signature';

const TOOL = tools.find((tool) => tool.id === 'text-behind-image');
const PREVIEW_MAX = 1100;
const EXPORT_MAX = 4096;
const MODEL_INPUT = 1024;
const FORMATS = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const makeLayer = (patch) => ({ ...newLayer({ strokeWidth: 0, size: 24, y: 0.35, ...patch }), behind: true, shadow: 0, spacing: 0 });

/** The photo and its subject cut out, at most `max` px on the long side. */
function buildStage(bitmap, mask, edges, max) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const photo = rasterize(bitmap, width, height);
  const alpha = refineAlpha(resizeMask(mask.mask, mask.width, mask.height, width, height), width, height, edges, scale);
  const subject = rasterize(bitmap, width, height);
  const ctx = subject.getContext('2d');
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
  ctx.putImageData(image, 0, 0);
  return { photo, subject, width, height };
}

function drawText(ctx, width, height, layers) {
  for (const layer of layers) {
    ctx.save();
    if (layer.shadow) {
      ctx.shadowColor = `rgba(0, 0, 0, ${layer.shadow / 100})`;
      ctx.shadowBlur = width * 0.015;
      ctx.shadowOffsetY = width * 0.005;
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${((layer.spacing / 100) * layer.size * width) / 100}px`;
    drawLayers(ctx, width, height, [layer]);
    ctx.restore();
  }
}

function paint(canvas, stage, layers, look) {
  const { photo, subject, width, height } = stage;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (look.blur) {
    const soft = blurCanvas(photo, (look.blur / 100) * width * 0.03);
    ctx.drawImage(soft, 0, 0, width, height);
    release(soft);
  } else ctx.drawImage(photo, 0, 0);
  if (look.dim) {
    ctx.fillStyle = `rgba(0, 0, 0, ${look.dim / 100})`;
    ctx.fillRect(0, 0, width, height);
  }
  drawText(ctx, width, height, layers.filter((layer) => layer.behind));
  ctx.drawImage(subject, 0, 0);
  drawText(ctx, width, height, layers.filter((layer) => !layer.behind));
}

export default function TextBehindImage() {
  const { locale, t } = useI18n();
  const s = t.textBehind;
  const c = t.textOnImage;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { bitmap, name, mask: { width, height, mask } }
  const [stage, setStage] = useState(null);
  const [layers, setLayers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [edges, setEdges] = useState(DEFAULT_EDGES);
  const [look, setLook] = useState({ blur: 0, dim: 0 });
  const [format, setFormat] = useState('png');
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [fonts, setFonts] = useState(false);
  const segmenter = useRef(null);
  const run = useRef(0);
  const canvasRef = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    loadScriptFont().then(() => setFonts(true), () => {});
    return () => segmenter.current?.terminate();
  }, []);

  async function load([file]) {
    if (!file) return;
    if (!isSupportedInput(file)) {
      setError(t.tool.drop.invalid);
      return;
    }
    const id = ++run.current;
    setError(null);
    setJob({ stage: 'starting' });
    try {
      const bitmap = await decodeFile(file);
      if (!segmenter.current) {
        const { createSegmenter } = await import('../../tools/background-remover/segmenter');
        segmenter.current = createSegmenter({
          onProgress: ({ loaded, total }) => setJob((current) => current && { stage: 'download', loaded, total }),
          onReady: () => setJob((current) => current && { stage: 'starting' }),
        });
      }
      const small = rasterize(bitmap, MODEL_INPUT, MODEL_INPUT);
      const pixels = small.getContext('2d').getImageData(0, 0, MODEL_INPUT, MODEL_INPUT);
      release(small);
      const mask = await segmenter.current.segment(pixels);
      if (id !== run.current) return;
      const first = makeLayer({ text: s.sample, bold: true });
      setLayers([first]);
      setSelectedId(first.id);
      setEdges(DEFAULT_EDGES);
      setLook({ blur: 0, dim: 0 });
      setImage({ bitmap, name: file.name.replace(/\.[^.]+$/, ''), mask });
    } catch (loadError) {
      if (id !== run.current) return;
      console.error(loadError);
      setError(t.aiJob.error);
    } finally {
      if (id === run.current) setJob(null);
    }
  }

  function cancel() {
    run.current++;
    segmenter.current?.terminate();
    segmenter.current = null;
    setJob(null);
  }

  useEffect(() => {
    if (!image) return undefined;
    const frame = requestAnimationFrame(() => setStage(buildStage(image.bitmap, image.mask, edges, PREVIEW_MAX)));
    return () => cancelAnimationFrame(frame);
  }, [image, edges]);

  useEffect(() => {
    if (!stage) return undefined;
    const frame = requestAnimationFrame(() => canvasRef.current && paint(canvasRef.current, stage, layers, look));
    return () => cancelAnimationFrame(frame);
  }, [stage, layers, look, fonts]);

  const selected = layers.find((layer) => layer.id === selectedId) ?? null;
  const set = (key) => (value) => setLayers((list) => list.map((layer) => (layer.id === selectedId ? { ...layer, [key]: value } : layer)));

  function add(patch) {
    const layer = makeLayer(patch);
    setLayers((list) => [...list, layer]);
    setSelectedId(layer.id);
  }

  function remove() {
    const left = layers.filter((layer) => layer.id !== selectedId);
    setLayers(left);
    setSelectedId(left.at(-1)?.id ?? null);
  }

  const point = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  function onPointerDown(event) {
    const canvas = event.currentTarget;
    const p = point(event);
    const id = hitLayer(canvas.getContext('2d'), canvas.width, canvas.height, layers, p.x, p.y);
    if (id == null) return;
    const layer = layers.find((item) => item.id === id);
    setSelectedId(id);
    canvas.setPointerCapture(event.pointerId);
    drag.current = { id, dx: layer.x - p.x, dy: layer.y - p.y };
  }

  function onPointerMove(event) {
    if (!drag.current) return;
    const { id, dx, dy } = drag.current;
    const p = point(event);
    const clamp = (value) => Math.min(1, Math.max(0, value));
    setLayers((list) => list.map((layer) => (layer.id === id ? { ...layer, x: clamp(p.x + dx), y: clamp(p.y + dy) } : layer)));
  }

  async function download(kind) {
    setSaving(true);
    try {
      const full = buildStage(image.bitmap, image.mask, edges, EXPORT_MAX);
      const canvas = document.createElement('canvas');
      if (kind === 'subject') saveBlob(await canvasToBlob(full.subject, 'image/png'), `${image.name}-subject.png`);
      else {
        paint(canvas, full, layers, look);
        saveBlob(await canvasToBlob(canvas, FORMATS[format], 0.93), `${image.name}-text.${format}`);
      }
      release(canvas, full.photo, full.subject);
    } catch (saveError) {
      console.error(saveError);
      setError(t.aiJob.error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!image || job ? (
        <>
          <FileDrop
            onFiles={load}
            accept={INPUT_ACCEPT}
            title={t.tool.drop.title}
            hint={t.tool.drop.hint}
            formats={t.imageTools.formats}
            icon={TbPhotoPlus}
            busyLabel={job ? s.cutting : undefined}
            error={error ?? undefined}
          />
          {job && <AiJob job={job} onCancel={cancel} />}
        </>
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <PreviewDock>
              <canvas
                ref={canvasRef}
                className="pe-canvas pe-canvas--drag"
                aria-label={c.previewLabel}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
              />
            </PreviewDock>
            <p className="field-hint">{c.dragHint}</p>
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{c.layers}</legend>
              <div className="cc-buttons cc-buttons--wide">
                {layers.map((layer, i) => (
                  <button key={layer.id} type="button" className={`cc-btn${layer.id === selectedId ? ' active' : ''}`} onClick={() => setSelectedId(layer.id)}>
                    {layer.text.trim().split('\n')[0].slice(0, 22) || `${c.layer} ${i + 1}`}
                  </button>
                ))}
              </div>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => add({ text: c.newText, y: 0.6, size: 12 })}>
                  <TbPlus aria-hidden="true" /> {c.add}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  disabled={!selected}
                  onClick={() => {
                    const { id: _, ...rest } = selected;
                    const copy = { ...makeLayer(), ...rest, y: Math.min(1, selected.y + 0.08) };
                    copy.id = makeLayer().id;
                    setLayers((list) => [...list, copy]);
                    setSelectedId(copy.id);
                  }}
                >
                  <TbCopy aria-hidden="true" /> {s.duplicate}
                </button>
                <button type="button" className="social-btn" onClick={remove} disabled={!selected}>
                  <TbTrash aria-hidden="true" /> {c.remove}
                </button>
              </div>
            </fieldset>

            {selected && (
              <fieldset className="panel-group">
                <legend>{c.text}</legend>
                <div className="field">
                  <label htmlFor="tbi-text">{c.text}</label>
                  <textarea id="tbi-text" rows={2} value={selected.text} onChange={(e) => set('text')(e.target.value)} />
                </div>
                <label className="check-field">
                  <input type="checkbox" checked={selected.behind} onChange={(e) => set('behind')(e.target.checked)} />
                  {s.behind}
                </label>
                <div className="field">
                  <label htmlFor="tbi-font">{c.font}</label>
                  <select id="tbi-font" value={selected.font} onChange={(e) => set('font')(e.target.value)}>
                    {Object.keys(FONTS).map((key) => (
                      <option key={key} value={key}>
                        {c.fonts[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <RangeField label={c.size} value={selected.size} min={2} max={60} unit="%" onChange={set('size')} />
                <RangeField label={s.spacing} value={selected.spacing} min={-15} max={60} unit="%" onChange={set('spacing')} />
                <HexColorField id="tbi-color" label={c.color} value={selected.color} onChange={set('color')} />
                <HexColorField id="tbi-stroke" label={c.stroke} value={selected.stroke} onChange={set('stroke')} />
                <RangeField label={c.strokeWidth} value={selected.strokeWidth} min={0} max={30} unit="%" onChange={set('strokeWidth')} />
                <RangeField label={s.shadow} value={selected.shadow} min={0} max={100} unit="%" onChange={set('shadow')} />
                <RangeField label={c.rotation} value={selected.rotation} min={-180} max={180} unit="°" onChange={set('rotation')} />
                <RangeField label={c.opacity} value={selected.opacity} min={10} max={100} unit="%" onChange={set('opacity')} />
                {['bold', 'italic', 'upper'].map((key) => (
                  <label key={key} className="check-field">
                    <input type="checkbox" checked={selected[key]} onChange={(e) => set(key)(e.target.checked)} />
                    {c[key]}
                  </label>
                ))}
              </fieldset>
            )}

            <fieldset className="panel-group">
              <legend>{s.picture}</legend>
              <RangeField label={s.blur} value={look.blur} min={0} max={100} unit="%" onChange={(blur) => setLook((l) => ({ ...l, blur }))} />
              <RangeField label={s.dim} value={look.dim} min={0} max={80} unit="%" onChange={(dim) => setLook((l) => ({ ...l, dim }))} />
              <RangeField label={s.grow} hint={s.growHint} value={edges.grow} min={-10} max={10} unit=" px" onChange={(grow) => setEdges((e) => ({ ...e, grow }))} />
              <RangeField label={s.feather} value={edges.feather} min={0} max={20} unit=" px" onChange={(feather) => setEdges((e) => ({ ...e, feather }))} />
            </fieldset>

            <fieldset className="panel-group">
              <legend>{c.save}</legend>
              <div className="field">
                <label htmlFor="tbi-format">{t.imageTools.format}</label>
                <select id="tbi-format" value={format} onChange={(e) => setFormat(e.target.value)}>
                  {Object.keys(FORMATS).map((key) => (
                    <option key={key} value={key}>
                      {key.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={() => download('picture')} disabled={saving}>
                  <TbDownload aria-hidden="true" /> {c.download}
                </button>
                <button type="button" className="social-btn" onClick={() => download('subject')} disabled={saving}>
                  <TbDownload aria-hidden="true" /> {s.saveSubject}
                </button>
                <label className="social-btn">
                  <TbPhotoPlus aria-hidden="true" /> {c.another}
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
              <p className="field-hint">{c.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="textBehind" how={s.how} faq={s.faq} />
    </section>
  );
}
