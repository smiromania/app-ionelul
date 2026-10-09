import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TbDownload, TbPhotoPlus, TbRefresh } from 'react-icons/tb';
import Dropzone from '../../components/tool/Dropzone';
import RangeField from '../../components/tool/RangeField';
import ToolHeader from '../../components/tool/ToolHeader';
import RelatedTools from '../../components/RelatedTools';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import {
  DEFAULT_EDGES,
  FORMATS,
  compose,
  exportImage,
  rasterize,
  refineAlpha,
  resizeMask,
  supportedFormats,
} from '../../tools/background-remover/compose';

const TOOL = tools.find((tool) => tool.id === 'background-remover');

/** Bigger images would need several GB of canvas memory on export. */
const MAX_MEGAPIXELS = 50;
/** Longest side of the on-screen preview; the download is always full size. */
const PREVIEW_MAX = 1280;
/** Approximate model download, for the first-run notice. */
const MODEL_MB = 45;
const SIZES = [100, 75, 50, 25];

const DEFAULT_BACKGROUND = { type: 'transparent', color: '#ffffff', blur: 12 };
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
  const [dropError, setDropError] = useState(null);
  const [image, setImage] = useState(null); // { name, full, mask, preview }

  const [edges, setEdges] = useState(DEFAULT_EDGES);
  const [background, setBackground] = useState(DEFAULT_BACKGROUND);
  const [output, setOutput] = useState(DEFAULT_OUTPUT);
  const [formats, setFormats] = useState(['png']);
  const [split, setSplit] = useState(50);
  const [exporting, setExporting] = useState(false);

  const segmenterRef = useRef(null);
  const fileRef = useRef(null);
  const originalRef = useRef(null);
  const resultRef = useRef(null);

  useEffect(() => {
    supportedFormats().then(setFormats);
    return () => segmenterRef.current?.terminate();
  }, []);

  async function getSegmenter() {
    if (!segmenterRef.current) {
      const { createSegmenter } = await import('../../tools/background-remover/segmenter');
      segmenterRef.current = createSegmenter({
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
      const result = await segmenter.segment(file);
      const mask = resizeMask(result.mask, result.width, result.height, full.width, full.height);

      const fit = fitWithin(full.width, full.height, PREVIEW_MAX);
      const preview = {
        ...fit,
        source: rasterize(full, fit.width, fit.height),
        mask: resizeMask(mask, full.width, full.height, fit.width, fit.height),
      };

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
      const alpha = refineAlpha(mask, width, height, edges, scale);
      const result = compose(source, alpha, width, height, background, scale);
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
    });
    return () => cancelAnimationFrame(frame);
  }, [phase, image, edges, background]);

  async function download() {
    setExporting(true);
    try {
      const blob = await exportImage({ source: image.full, mask: image.mask, edges, background, ...output });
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
            <p className="field-hint">{s.status.modelNote.replace('{size}', MODEL_MB)}</p>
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
              className="bgr-stage"
              style={{ '--split': `${split}%`, aspectRatio: `${image.preview.width} / ${image.preview.height}` }}
            >
              <canvas ref={originalRef} className="bgr-stage__original" aria-label={s.view.original} />
              <canvas ref={resultRef} className="bgr-stage__result" aria-label={s.view.result} />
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
              <legend>{s.background.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.background.heading}>
                {['transparent', 'color', 'blur'].map((type) => (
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
              {background.type === 'color' && (
                <div className="field field--inline">
                  <label htmlFor="bgr-color">{s.background.colorLabel}</label>
                  <input
                    id="bgr-color"
                    type="color"
                    value={background.color}
                    onChange={(event) =>
                      setBackground((current) => ({ ...current, color: event.target.value }))
                    }
                  />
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
