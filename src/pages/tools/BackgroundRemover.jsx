import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TbArrowBackUp, TbDownload, TbPhotoPlus, TbRefresh } from 'react-icons/tb';
import HexColorField from '../../components/tool/HexColorField';
import Dropzone from '../../components/tool/Dropzone';
import { toBrowserImage } from '../../components/tool/heic';
import RangeField from '../../components/tool/RangeField';
import ToolHeader from '../../components/tool/ToolHeader';
import RelatedTools from '../../components/RelatedTools';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import {
  DEFAULT_EDGES,
  DEFAULT_EFFECTS,
  FORMATS,
  applyPaint,
  compose,
  exportImage,
  rasterize,
  refineAlpha,
  release,
  resizeMask,
  supportedFormats,
} from '../../tools/background-remover/compose';
import { createPaint } from '../../tools/background-remover/paint';

const TOOL = tools.find((tool) => tool.id === 'background-remover');

/** Bigger images would need several GB of canvas memory on export. */
const MAX_MEGAPIXELS = 50;
/** Longest side of the on-screen preview; the download is always full size. */
const PREVIEW_MAX = 1280;
/** Model input size. A full-size phone photo in the worker crashed mobile tabs. */
const MODEL_INPUT = 1024;
const SIZES = [100, 75, 50, 25];
const TOOLS = ['compare', 'restore', 'erase'];

const DEFAULT_BACKGROUND = { type: 'transparent', color: '#ffffff', color2: '#4f46e5', angle: 135, image: null, blur: 12 };
const BACKGROUND_TYPES = ['transparent', 'color', 'gradient', 'image', 'blur'];
const DEFAULT_OUTPUT = { format: 'png', quality: 90, size: 100, crop: false };

function fitWithin(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

function formatMb(bytes) {
  return (bytes / 1e6).toFixed(0);
}

export default function BackgroundRemover() {
  const { locale, t, to } = useI18n();
  const s = t.bgRemover;
  useSeo({
    locale,
    ...pageMeta(locale, TOOL.id),
    basePath: TOOL.path,
    jsonLd: pageJsonLd(locale, TOOL.id),
  });

  // idle -> working -> ready, or error from working
  const [phase, setPhase] = useState('idle');
  const [stage, setStage] = useState('starting'); // starting | downloading | processing
  const [progress, setProgress] = useState(null);
  const [modelMb, setModelMb] = useState(45); // the worker reports the real size once it picks a backend
  const [dropError, setDropError] = useState(null);
  const [image, setImage] = useState(null); // { name, full, mask, preview }

  const [edges, setEdges] = useState(DEFAULT_EDGES);
  const [background, setBackground] = useState(DEFAULT_BACKGROUND);
  const [effects, setEffects] = useState(DEFAULT_EFFECTS);
  const [backgroundError, setBackgroundError] = useState(false);
  const [output, setOutput] = useState(DEFAULT_OUTPUT);
  const [formats, setFormats] = useState(['png']);
  const [split, setSplit] = useState(50);
  const [exporting, setExporting] = useState(false);
  // compare: before/after slider; restore / erase: brush on the preview
  const [tool, setTool] = useState('compare');
  const [brush, setBrush] = useState(40); // diameter in screen pixels
  const [paintVersion, setPaintVersion] = useState(0);

  const segmenterRef = useRef(null);
  const fileRef = useRef(null);
  const originalRef = useRef(null);
  const resultRef = useRef(null);
  const paintRef = useRef(null);
  const strokeRef = useRef(null);
  const cursorRef = useRef(null);

  useEffect(() => {
    supportedFormats().then(setFormats);
    return () => segmenterRef.current?.terminate();
  }, []);

  async function getSegmenter() {
    if (!segmenterRef.current) {
      const { createSegmenter } = await import('../../tools/background-remover/segmenter');
      segmenterRef.current = createSegmenter({
        onBackend: ({ mb }) => setModelMb(mb),
        onReady: () => setStage('processing'),
        onProgress: (p) => {
          // Small config files finish first, so "all bytes loaded" isn't "ready";
          // the worker's ready message flips this to processing.
          setProgress(p);
          setStage('downloading');
        },
      });
    }
    return segmenterRef.current;
  }

  async function process(file) {
    fileRef.current = file;
    setDropError(null);
    setPhase('working');
    setStage(segmenterRef.current ? 'processing' : 'starting');

    try {
      const bitmap = await createImageBitmap(file);
      const megapixels = (bitmap.width * bitmap.height) / 1e6;
      if (megapixels > MAX_MEGAPIXELS) {
        bitmap.close();
        setDropError(t.tool.drop.tooLarge.replace('{max}', MAX_MEGAPIXELS));
        setPhase('idle');
        return;
      }

      const full = rasterize(bitmap, bitmap.width, bitmap.height);
      bitmap.close();

      const segmenter = await getSegmenter();
      const inputCanvas = rasterize(full, MODEL_INPUT, MODEL_INPUT);
      const input = inputCanvas.getContext('2d').getImageData(0, 0, MODEL_INPUT, MODEL_INPUT);
      release(inputCanvas);
      const result = await segmenter.segment(input);
      const mask = resizeMask(result.mask, result.width, result.height, full.width, full.height);

      const fit = fitWithin(full.width, full.height, PREVIEW_MAX);
      const preview = {
        ...fit,
        source: rasterize(full, fit.width, fit.height),
        mask: resizeMask(mask, full.width, full.height, fit.width, fit.height),
      };

      paintRef.current = createPaint(fit.width, fit.height);
      setTool('compare');
      setImage({ name: file.name, full, mask, preview });
      setPhase('ready');
    } catch (error) {
      console.error(error);
      setPhase('error');
    }
  }

  // Redraw the preview whenever a setting changes, at most once per frame.
  useEffect(() => {
    if (phase !== 'ready' || !image) return undefined;
    const frame = requestAnimationFrame(() => {
      const { source, mask, width, height, scale } = image.preview;
      const alpha = applyPaint(refineAlpha(mask, width, height, edges, scale), width, height, currentPaint());
      const result = compose(source, alpha, width, height, background, scale, effects);
      for (const [ref, canvas] of [
        [resultRef, result],
        [originalRef, source],
      ]) {
        const target = ref.current;
        if (!target) continue;
        target.width = width;
        target.height = height;
        const ctx = target.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(canvas, 0, 0);
      }
      release(result);
    });
    return () => cancelAnimationFrame(frame);
  }, [phase, image, edges, background, effects, paintVersion]);

  const redrawPaint = () => setPaintVersion((v) => v + 1);

  function undoPaint() {
    paintRef.current?.undo();
    redrawPaint();
  }

  useEffect(() => {
    if (phase !== 'ready') return undefined;
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        if (event.target.closest?.('input, textarea, select')) return;
        event.preventDefault();
        paintRef.current?.undo();
        setPaintVersion((v) => v + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  /** Pointer position in preview pixels, plus the screen-to-preview ratio. */
  function toPreview(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = image.preview.width / rect.width;
    return {
      x: (event.clientX - rect.left) * ratio,
      y: (event.clientY - rect.top) * (image.preview.height / rect.height),
      ratio,
    };
  }

  function moveCursor(event) {
    const cursor = cursorRef.current;
    if (!cursor) return;
    const rect = event.currentTarget.getBoundingClientRect();
    cursor.style.display = 'block';
    cursor.style.left = `${event.clientX - rect.left}px`;
    cursor.style.top = `${event.clientY - rect.top}px`;
  }

  function paintTo(event) {
    const point = toPreview(event);
    paintRef.current.line(strokeRef.current ?? point, point, brush * point.ratio, tool);
    strokeRef.current = point;
    redrawPaint();
  }

  async function download() {
    setExporting(true);
    try {
      const blob = await exportImage({
        source: image.full,
        mask: image.mask,
        edges,
        paint: currentPaint(),
        background,
        effects,
        ...output,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${image.name.replace(/\.[^.]+$/, '')}-no-bg.${FORMATS[output.format].ext}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setExporting(false);
    }
  }

  /** The brush layers, or null when nothing is painted (saves two full-size canvases on export). */
  function currentPaint() {
    const paint = paintRef.current;
    return paint && !paint.isEmpty ? paint : null;
  }

  async function pickBackgroundImage(file) {
    if (!file) return;
    setBackgroundError(false);
    try {
      const bitmap = await createImageBitmap(await toBrowserImage(file));
      setBackground((current) => ({ ...current, image: bitmap }));
    } catch {
      setBackgroundError(true);
    }
  }

  function reset() {
    setImage(null);
    setPhase('idle');
  }

  const setEdge = (key) => (value) => setEdges((current) => ({ ...current, [key]: value }));
  const setOut = (key) => (value) => setOutput((current) => ({ ...current, [key]: value }));
  const format = FORMATS[output.format];
  const percent = progress?.total ? Math.round((progress.loaded / progress.total) * 100) : null;

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {phase === 'idle' && <Dropzone onFile={process} error={dropError} />}

      {phase === 'working' && (
        <div className="tool-status" role="status" aria-live="polite">
          <p className="tool-status__label">
            {stage === 'downloading' ? s.status.downloading : stage === 'starting' ? s.status.starting : s.status.processing}
            {stage === 'downloading' && percent !== null && (
              <span className="tool-status__value">
                {' '}
                {percent}% ({formatMb(progress.loaded)} / {formatMb(progress.total)} MB)
              </span>
            )}
          </p>
          {stage === 'downloading' && percent !== null ? (
            <progress className="tool-progress" max={100} value={percent} />
          ) : (
            <progress className="tool-progress" />
          )}
          {stage !== 'processing' && (
            <p className="field-hint">{s.status.modelNote.replace('{size}', modelMb)}</p>
          )}
        </div>
      )}

      {phase === 'error' && (
        <div className="tool-status">
          <p className="form-status form-status--error" role="alert">
            {s.status.error}
          </p>
          <div className="tool-actions">
            <button type="button" className="contact-btn" onClick={() => process(fileRef.current)}>
              <TbRefresh aria-hidden="true" /> {s.status.retry}
            </button>
            <button type="button" className="social-btn" onClick={reset}>
              <TbPhotoPlus aria-hidden="true" /> {s.output.newImage}
            </button>
          </div>
        </div>
      )}

      {phase === 'ready' && image && (
        <div className="bgr-workspace">
          <div className="bgr-stage-wrap">
            <div
              className={`bgr-stage${tool === 'compare' ? '' : ' bgr-stage--paint'}`}
              style={{
                '--split': `${split}%`,
                '--aspect': image.preview.width / image.preview.height,
                aspectRatio: `${image.preview.width} / ${image.preview.height}`,
              }}
            >
              <canvas ref={originalRef} className="bgr-stage__original" aria-label={s.view.original} />
              <canvas ref={resultRef} className="bgr-stage__result" aria-label={s.view.result} />
              {tool === 'compare' ? (
                <>
                  <span className="bgr-stage__divider" aria-hidden="true" />
                  <span className="bgr-stage__tag bgr-stage__tag--left" aria-hidden="true">
                    {s.view.result}
                  </span>
                  <span className="bgr-stage__tag bgr-stage__tag--right" aria-hidden="true">
                    {s.view.original}
                  </span>
                  <input
                    type="range"
                    className="bgr-stage__slider"
                    min={0}
                    max={100}
                    value={split}
                    aria-label={s.view.compare}
                    onChange={(event) => setSplit(Number(event.target.value))}
                  />
                </>
              ) : (
                <div
                  className="bgr-stage__paint"
                  data-testid="bgr-paint"
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    paintRef.current.begin();
                    strokeRef.current = null;
                    paintTo(event);
                  }}
                  onPointerMove={(event) => {
                    moveCursor(event);
                    if (strokeRef.current) paintTo(event);
                  }}
                  onPointerUp={() => (strokeRef.current = null)}
                  onPointerCancel={() => (strokeRef.current = null)}
                  onPointerLeave={() => {
                    if (cursorRef.current) cursorRef.current.style.display = 'none';
                  }}
                >
                  <span
                    ref={cursorRef}
                    className="bgr-stage__cursor"
                    style={{ width: brush, height: brush }}
                    aria-hidden="true"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.edges.heading}</legend>
              <RangeField
                label={s.edges.threshold}
                hint={s.edges.thresholdHint}
                value={edges.threshold}
                min={1}
                max={99}
                unit="%"
                onChange={setEdge('threshold')}
              />
              <RangeField
                label={s.edges.softness}
                hint={s.edges.softnessHint}
                value={edges.softness}
                min={0}
                max={100}
                unit="%"
                onChange={setEdge('softness')}
              />
              <RangeField
                label={s.edges.grow}
                hint={s.edges.growHint}
                value={edges.grow}
                min={-20}
                max={20}
                unit=" px"
                onChange={setEdge('grow')}
              />
              <RangeField
                label={s.edges.feather}
                hint={s.edges.featherHint}
                value={edges.feather}
                min={0}
                max={20}
                unit=" px"
                onChange={setEdge('feather')}
              />
              <button type="button" className="text-btn" onClick={() => setEdges(DEFAULT_EDGES)}>
                <TbRefresh aria-hidden="true" /> {s.edges.reset}
              </button>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.paint.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.paint.heading}>
                {TOOLS.map((key) => (
                  <label key={key} className={tool === key ? 'active' : ''}>
                    <input
                      type="radio"
                      name="bgr-tool"
                      value={key}
                      checked={tool === key}
                      onChange={() => setTool(key)}
                      className="visually-hidden"
                    />
                    {s.paint[key]}
                  </label>
                ))}
              </div>
              <p className="field-hint">{s.paint.hint}</p>
              {tool !== 'compare' && (
                <RangeField label={s.paint.size} value={brush} min={5} max={150} unit=" px" onChange={setBrush} />
              )}
              <div className="text-btn-row">
                <button type="button" className="text-btn" onClick={undoPaint} disabled={!paintRef.current?.canUndo}>
                  <TbArrowBackUp aria-hidden="true" /> {s.paint.undo}
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    paintRef.current?.clear();
                    redrawPaint();
                  }}
                  disabled={!currentPaint()}
                >
                  <TbRefresh aria-hidden="true" /> {s.paint.reset}
                </button>
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.background.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.background.heading}>
                {BACKGROUND_TYPES.map((type) => (
                  <label key={type} className={background.type === type ? 'active' : ''}>
                    <input
                      type="radio"
                      name="bgr-background"
                      value={type}
                      checked={background.type === type}
                      onChange={() => setBackground((current) => ({ ...current, type }))}
                      className="visually-hidden"
                    />
                    {s.background[type]}
                  </label>
                ))}
              </div>
              {(background.type === 'color' || background.type === 'gradient') && (
                <HexColorField
                  id="bgr-color"
                  label={s.background.colorLabel}
                  value={background.color}
                  onChange={(color) => setBackground((current) => ({ ...current, color }))}
                />
              )}
              {background.type === 'gradient' && (
                <>
                  <HexColorField
                    id="bgr-color2"
                    label={s.background.color2Label}
                    value={background.color2}
                    onChange={(color2) => setBackground((current) => ({ ...current, color2 }))}
                  />
                  <RangeField
                    label={s.background.angleLabel}
                    value={background.angle}
                    min={0}
                    max={360}
                    step={15}
                    unit="°"
                    onChange={(angle) => setBackground((current) => ({ ...current, angle }))}
                  />
                </>
              )}
              {background.type === 'image' && (
                <div className="field">
                  <label htmlFor="bgr-bg-image">{s.background.imageLabel}</label>
                  <input
                    id="bgr-bg-image"
                    type="file"
                    accept="image/*"
                    onChange={(event) => {
                      pickBackgroundImage(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                  {backgroundError && <small className="field-hint" role="alert">{s.background.imageError}</small>}
                </div>
              )}
              {background.type === 'blur' && (
                <RangeField
                  label={s.background.blurLabel}
                  value={background.blur}
                  min={2}
                  max={40}
                  unit=" px"
                  onChange={(blur) => setBackground((current) => ({ ...current, blur }))}
                />
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.effects.heading}</legend>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={effects.outline.on}
                  onChange={(event) =>
                    setEffects((current) => ({ ...current, outline: { ...current.outline, on: event.target.checked } }))
                  }
                />
                {s.effects.outline}
              </label>
              {effects.outline.on && (
                <>
                  <RangeField
                    label={s.effects.outlineWidth}
                    value={effects.outline.width}
                    min={2}
                    max={60}
                    unit=" px"
                    onChange={(width) =>
                      setEffects((current) => ({ ...current, outline: { ...current.outline, width } }))
                    }
                  />
                  <HexColorField
                    id="bgr-outline-color"
                    label={s.effects.outlineColor}
                    value={effects.outline.color}
                    onChange={(color) =>
                      setEffects((current) => ({ ...current, outline: { ...current.outline, color } }))
                    }
                  />
                </>
              )}
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={effects.shadow.on}
                  onChange={(event) =>
                    setEffects((current) => ({ ...current, shadow: { ...current.shadow, on: event.target.checked } }))
                  }
                />
                {s.effects.shadow}
              </label>
              {effects.shadow.on &&
                [
                  ['blur', s.effects.shadowBlur, 0, 60, ' px'],
                  ['y', s.effects.shadowOffset, -60, 60, ' px'],
                  ['opacity', s.effects.shadowOpacity, 5, 100, '%'],
                ].map(([key, label, min, max, unit]) => (
                  <RangeField
                    key={key}
                    label={label}
                    value={effects.shadow[key]}
                    min={min}
                    max={max}
                    unit={unit}
                    onChange={(value) =>
                      setEffects((current) => ({ ...current, shadow: { ...current.shadow, [key]: value } }))
                    }
                  />
                ))}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.output.heading}</legend>
              <div className="field-row field-row--tight">
                <div className="field">
                  <label htmlFor="bgr-format">{s.output.format}</label>
                  <select
                    id="bgr-format"
                    value={output.format}
                    onChange={(event) => setOut('format')(event.target.value)}
                  >
                    {formats.map((key) => (
                      <option key={key} value={key}>
                        {FORMATS[key].ext.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="bgr-size">{s.output.size}</label>
                  <select
                    id="bgr-size"
                    value={output.size}
                    onChange={(event) => setOut('size')(Number(event.target.value))}
                  >
                    {SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}% ({Math.round((image.full.width * size) / 100)} ×{' '}
                        {Math.round((image.full.height * size) / 100)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {format.lossy && (
                <RangeField
                  label={s.output.quality}
                  value={output.quality}
                  min={10}
                  max={100}
                  unit="%"
                  onChange={setOut('quality')}
                />
              )}
              {!format.alpha && background.type === 'transparent' && (
                <p className="field-hint">{s.output.jpegNote}</p>
              )}
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={output.crop}
                  onChange={(event) => setOut('crop')(event.target.checked)}
                />
                {s.output.crop}
              </label>

              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={exporting}>
                  <TbDownload aria-hidden="true" /> {s.output.download} {format.ext.toUpperCase()}
                </button>
                <button type="button" className="social-btn" onClick={reset}>
                  <TbPhotoPlus aria-hidden="true" /> {s.output.newImage}
                </button>
              </div>
            </fieldset>
          </div>
        </div>
      )}

      <p className="tool-feedback">
        <Link to={`${to('/feedback')}?tool=${TOOL.id}`} className="link-normal">
          {t.tool.feedbackLink}
        </Link>
      </p>
      {/* libheif is LGPL-3.0: name it and link its source. */}
      <p className="tool-credits">
        {t.tool.credits}{' '}
        <a href="https://huggingface.co/schirrmacher/ormbg" target="_blank" rel="noreferrer">
          ormbg
        </a>{' '}
        (Apache-2.0) ·{' '}
        <a href="https://github.com/microsoft/onnxruntime" target="_blank" rel="noreferrer">
          ONNX Runtime
        </a>{' '}
        (MIT) ·{' '}
        <a href="https://github.com/huggingface/transformers.js" target="_blank" rel="noreferrer">
          Transformers.js
        </a>{' '}
        (Apache-2.0) ·{' '}
        <a href="https://github.com/strukturag/libheif" target="_blank" rel="noreferrer">
          libheif
        </a>{' '}
        via{' '}
        <a href="https://github.com/hoppergee/heic-to" target="_blank" rel="noreferrer">
          heic-to
        </a>{' '}
        (LGPL-3.0)
      </p>

      <section className="tool-info" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-heading">
          {t.tool.howHeading}
        </h2>
        <ol className="how-steps">
          {s.how.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <RelatedTools id={TOOL.id} placement="inline" />

      <section className="tool-info" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="section-heading">
          {t.tool.faqHeading}
        </h2>
        <div className="faq">
          {s.faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </section>
  );
}
