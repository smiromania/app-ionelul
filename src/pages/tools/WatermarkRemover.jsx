import { useEffect, useRef, useState } from 'react';
import { TbArrowBackUp, TbDownload, TbEraser, TbLoader2, TbPhotoPlus, TbRefresh, TbWand } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import SplitSlider from '../../components/tool/SplitSlider';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { INPUT_ACCEPT, canvasToBlob, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { refineMark } from '../../tools/inpaint/refine';

const TOOL = tools.find((tool) => tool.id === 'watermark-remover');
/** Worked on at most this size: a 12 MP phone photo fits whole. */
const WORK_MAX = 4096;
/** The marks are drawn on, and the image shown at, this size. */
const PREVIEW_MAX = 1400;
/** Each step holds a full-size copy of the image (up to 64 MB). */
const MAX_UNDO = 3;
const MAX_MARK_UNDO = 10;
const TOOLS = ['paint', 'erase', 'compare'];
const MARK_COLOR = '#ff2d55';

/**
 * The marks narrowed to the watermark's strokes (see refine.js), worked out on
 * the preview-size picture around the marks only.
 */
function fitToStrokes(mask, current) {
  const { width, height } = mask;
  const marks = mask.getContext('2d').getImageData(0, 0, width, height).data;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!marks[(y * width + x) * 4 + 3]) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) return mask;
  // Strokes up to about 1/30 of the picture wide count as a watermark's.
  const radius = Math.max(width, height) / 60;
  const margin = Math.ceil(radius * 3);
  const cx = Math.max(0, x0 - margin);
  const cy = Math.max(0, y0 - margin);
  const cw = Math.min(width, x1 + margin + 1) - cx;
  const ch = Math.min(height, y1 + margin + 1) - cy;
  const view = document.createElement('canvas');
  view.width = cw;
  view.height = ch;
  const vctx = view.getContext('2d', { willReadFrequently: true });
  vctx.imageSmoothingQuality = 'high';
  vctx.drawImage(current, (cx / width) * current.width, (cy / height) * current.height, (cw / width) * current.width, (ch / height) * current.height, 0, 0, cw, ch);
  const rgba = vctx.getImageData(0, 0, cw, ch).data;
  const mark = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) mark[y * cw + x] = marks[((cy + y) * width + cx + x) * 4 + 3] ? 1 : 0;
  }
  const fitted = refineMark(rgba, mark, cw, ch, radius);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const octx = out.getContext('2d');
  const image = octx.createImageData(cw, ch);
  for (let p = 0; p < fitted.length; p++) image.data[p * 4 + 3] = fitted[p] ? 255 : 0;
  octx.putImageData(image, cx, cy);
  return out;
}

function sizedCanvas(source, max) {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function WatermarkRemover() {
  const { locale, t } = useI18n();
  const s = t.watermarkRemover;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { name, type, width, height, previewWidth, previewHeight }
  const [error, setError] = useState(null);
  const [tool, setTool] = useState('paint');
  const [brush, setBrush] = useState(30);
  const [split, setSplit] = useState(50);
  const [status, setStatus] = useState(null); // null | { kind: 'download', pct } | { kind: 'work', done, total } | { kind: 'error' }
  useJobActivity(status !== null && status.kind !== 'error');
  const [marked, setMarked] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [markUndoCount, setMarkUndoCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [fitStrokes, setFitStrokes] = useState(true);

  const originalRef = useRef(null); // full-size canvas, never changed
  const currentRef = useRef(null); // full-size canvas with the removals so far
  const historyRef = useRef([]);
  const markHistoryRef = useRef([]);
  const maskRef = useRef(null); // preview-size canvas with the marks
  const originalView = useRef(null);
  const resultView = useRef(null);
  const maskView = useRef(null);
  const cursorRef = useRef(null);
  const strokeRef = useRef(null);
  const inpainter = useRef(null);

  useEffect(() => () => inpainter.current?.terminate(), []);

  async function open(files) {
    const file = files[0];
    if (!file) return;
    if (!isSupportedInput(file)) {
      setError(t.imageTools.invalid.replace('{name}', file.name));
      return;
    }
    try {
      const bitmap = await decodeFile(file);
      const full = sizedCanvas(bitmap, WORK_MAX);
      bitmap.close?.();
      originalRef.current = full;
      currentRef.current = sizedCanvas(full, WORK_MAX);
      const preview = sizedCanvas(full, PREVIEW_MAX);
      const mask = document.createElement('canvas');
      mask.width = preview.width;
      mask.height = preview.height;
      // Read back on every stroke (undo, "anything marked?"): keep it in memory, not on the GPU.
      mask.getContext('2d', { willReadFrequently: true });
      maskRef.current = mask;
      historyRef.current = [];
      markHistoryRef.current = [];
      setUndoCount(0);
      setMarkUndoCount(0);
      setMarked(false);
      setStatus(null);
      setError(null);
      setTool('paint');
      setImage({ name: file.name, type: file.type, width: full.width, height: full.height, previewWidth: preview.width, previewHeight: preview.height });
    } catch (err) {
      console.error(err);
      setError(t.imageTools.invalid.replace('{name}', file.name));
    }
  }

  /** Redraws the on-screen original, result and marks from the full-size canvases. */
  function redraw() {
    if (!image) return;
    for (const [view, source] of [
      [originalView.current, originalRef.current],
      [resultView.current, currentRef.current],
    ]) {
      if (!view || !source) continue;
      view.width = image.previewWidth;
      view.height = image.previewHeight;
      const ctx = view.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, view.width, view.height);
    }
    redrawMarks();
  }

  function redrawMarks() {
    const view = maskView.current;
    if (!view || !maskRef.current) return;
    view.width = maskRef.current.width;
    view.height = maskRef.current.height;
    view.getContext('2d').drawImage(maskRef.current, 0, 0);
  }

  useEffect(redraw, [image]);

  function toPreview(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = image.previewWidth / rect.width;
    return { x: (event.clientX - rect.left) * ratio, y: (event.clientY - rect.top) * (image.previewHeight / rect.height), ratio };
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
    const from = strokeRef.current ?? point;
    const ctx = maskRef.current.getContext('2d');
    ctx.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = MARK_COLOR;
    ctx.fillStyle = MARK_COLOR;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brush * point.ratio;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(point.x + 0.01, point.y);
    ctx.stroke();
    strokeRef.current = point;
    redrawMarks();
  }

  function beginStroke(event) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const mask = maskRef.current;
    markHistoryRef.current.push(mask.getContext('2d').getImageData(0, 0, mask.width, mask.height));
    if (markHistoryRef.current.length > MAX_MARK_UNDO) markHistoryRef.current.shift();
    setMarkUndoCount(markHistoryRef.current.length);
    strokeRef.current = null;
    paintTo(event);
    if (tool === 'paint') setMarked(true);
  }

  function endStroke() {
    if (!strokeRef.current) return;
    strokeRef.current = null;
    if (tool === 'erase') setMarked(hasMarks());
  }

  function hasMarks() {
    const mask = maskRef.current;
    const { data } = mask.getContext('2d').getImageData(0, 0, mask.width, mask.height);
    for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
    return false;
  }

  function undoMark() {
    const step = markHistoryRef.current.pop();
    if (!step) return;
    maskRef.current.getContext('2d').putImageData(step, 0, 0);
    setMarkUndoCount(markHistoryRef.current.length);
    setMarked(hasMarks());
    redrawMarks();
  }

  function clearMarks() {
    const mask = maskRef.current;
    mask.getContext('2d').clearRect(0, 0, mask.width, mask.height);
    markHistoryRef.current = [];
    setMarkUndoCount(0);
    setMarked(false);
    redrawMarks();
  }

  async function removeMarked() {
    const current = currentRef.current;
    const { width, height } = current;
    // The marks scaled up to the working size, as a 0/1 mask.
    const scaled = document.createElement('canvas');
    scaled.width = width;
    scaled.height = height;
    scaled.getContext('2d').drawImage(fitStrokes ? fitToStrokes(maskRef.current, current) : maskRef.current, 0, 0, width, height);
    const alpha = scaled.getContext('2d').getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(width * height);
    for (let p = 0; p < mask.length; p++) mask[p] = alpha[p * 4 + 3] > 0 ? 1 : 0;
    const rgba = current.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;

    setStatus({ kind: 'work', done: 0, total: 0 });
    try {
      if (!inpainter.current) {
        const { createInpainter } = await import('../../tools/inpaint/client');
        inpainter.current = createInpainter({
          onDownload: ({ loaded, total }) => setStatus({ kind: 'download', pct: Math.round((loaded / total) * 100) }),
          onProgress: ({ done, total }) => setStatus({ kind: 'work', done, total }),
        });
      }
      const filled = await inpainter.current.inpaint(width, height, rgba, mask);
      historyRef.current.push(sizedCanvas(current, WORK_MAX));
      if (historyRef.current.length > MAX_UNDO) historyRef.current.shift();
      setUndoCount(historyRef.current.length);
      current.getContext('2d').putImageData(new ImageData(filled, width, height), 0, 0);
      clearMarks();
      setStatus(null);
      redraw();
    } catch (err) {
      console.error(err);
      setStatus({ kind: 'error' });
    }
  }

  function undoRemoval() {
    const previous = historyRef.current.pop();
    if (!previous) return;
    currentRef.current.getContext('2d').drawImage(previous, 0, 0);
    setUndoCount(historyRef.current.length);
    redraw();
  }

  function startOver() {
    currentRef.current.getContext('2d').drawImage(originalRef.current, 0, 0);
    historyRef.current = [];
    setUndoCount(0);
    clearMarks();
    redraw();
  }

  async function download() {
    setSaving(true);
    try {
      const type = image.type === 'image/png' || image.type === 'image/webp' ? image.type : 'image/jpeg';
      const blob = await canvasToBlob(currentRef.current, type, 0.92);
      const ext = { 'image/png': 'png', 'image/webp': 'webp' }[type] ?? 'jpg';
      saveBlob(blob, `${image.name.replace(/\.[^.]+$/, '')}-clean.${ext}`);
    } finally {
      setSaving(false);
    }
  }

  const working = status?.kind === 'work' || status?.kind === 'download';
  const statusText =
    status?.kind === 'download'
      ? s.downloading.replace('{pct}', status.pct)
      : status?.kind === 'work'
        ? status.total > 1
          ? s.workingParts.replace('{done}', status.done).replace('{total}', status.total)
          : s.working
        : status?.kind === 'error'
          ? s.error
          : null;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!image ? (
        <FileDrop
          onFiles={open}
          accept={INPUT_ACCEPT}
          icon={TbPhotoPlus}
          title={t.tool.drop.title}
          hint={t.tool.drop.hint}
          formats={t.imageTools.formats}
          cameraLabel={t.tool.drop.camera}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="bgr-stage-wrap">
            <PreviewDock
              className={`bgr-stage wmr-stage${tool === 'compare' ? '' : ' bgr-stage--paint'}`}
              style={{ '--split': `${split}%`, '--aspect': image.previewWidth / image.previewHeight, aspectRatio: `${image.previewWidth} / ${image.previewHeight}` }}
            >
              <canvas ref={originalView} className="bgr-stage__original" aria-label={s.view.original} />
              <canvas ref={resultView} className="bgr-stage__result" data-dock aria-label={s.view.result} />
              <canvas ref={maskView} className="wmr-stage__marks" hidden={tool === 'compare'} aria-hidden="true" />
              {tool === 'compare' ? (
                <>
                  <span className="bgr-stage__divider" aria-hidden="true" />
                  <span className="bgr-stage__tag bgr-stage__tag--left" aria-hidden="true">
                    {s.view.result}
                  </span>
                  <span className="bgr-stage__tag bgr-stage__tag--right" aria-hidden="true">
                    {s.view.original}
                  </span>
                  <SplitSlider className="bgr-stage__slider" value={split} onChange={setSplit} label={s.view.compare} />
                </>
              ) : (
                <div
                  className="bgr-stage__paint"
                  data-testid="wmr-paint"
                  onPointerDown={(event) => !working && beginStroke(event)}
                  onPointerMove={(event) => {
                    moveCursor(event);
                    if (strokeRef.current) paintTo(event);
                  }}
                  onPointerUp={endStroke}
                  onPointerCancel={endStroke}
                  onPointerLeave={() => {
                    if (cursorRef.current) cursorRef.current.style.display = 'none';
                  }}
                >
                  <span ref={cursorRef} className="bgr-stage__cursor" style={{ width: brush, height: brush }} aria-hidden="true" />
                </div>
              )}
              {working && (
                <div className="wmr-stage__busy" role="status">
                  <TbLoader2 className="spin" aria-hidden="true" /> {statusText}
                </div>
              )}
            </PreviewDock>
            <p className="field-hint">{s.hint}</p>
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.markHeading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.markHeading}>
                {TOOLS.map((key) => (
                  <label key={key} className={tool === key ? 'active' : ''}>
                    <input type="radio" name="wmr-tool" value={key} checked={tool === key} onChange={() => setTool(key)} className="visually-hidden" />
                    {s.tools[key]}
                  </label>
                ))}
              </div>
              {tool !== 'compare' && <RangeField label={s.size} value={brush} min={5} max={120} unit=" px" onChange={setBrush} />}
              <div className="text-btn-row">
                <button type="button" className="text-btn" onClick={undoMark} disabled={!markUndoCount || working}>
                  <TbArrowBackUp aria-hidden="true" /> {s.undoMark}
                </button>
                <button type="button" className="text-btn" onClick={clearMarks} disabled={!marked || working}>
                  <TbEraser aria-hidden="true" /> {s.clearMarks}
                </button>
              </div>
              <label className="check-field">
                <input type="checkbox" checked={fitStrokes} onChange={(event) => setFitStrokes(event.target.checked)} />
                {s.fitStrokes}
              </label>
              <small className="field-hint">{s.fitStrokesHint}</small>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={removeMarked} disabled={!marked || working}>
                  {working ? <TbLoader2 className="spin" aria-hidden="true" /> : <TbWand aria-hidden="true" />} {s.run}
                </button>
              </div>
              {statusText ? (
                <p className={status?.kind === 'error' ? 'form-status form-status--error' : 'field-hint'} role="status">
                  {statusText}
                </p>
              ) : (
                <p className="field-hint">{marked ? s.ready : s.nothingMarked}</p>
              )}
              <div className="text-btn-row">
                <button type="button" className="text-btn" onClick={undoRemoval} disabled={!undoCount || working}>
                  <TbArrowBackUp aria-hidden="true" /> {s.undoRemoval}
                </button>
                <button type="button" className="text-btn" onClick={startOver} disabled={!undoCount || working}>
                  <TbRefresh aria-hidden="true" /> {s.startOver}
                </button>
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.exportHeading}</legend>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={saving || working}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
                <label className="social-btn">
                  <TbPhotoPlus aria-hidden="true" /> {s.newImage}
                  <input
                    type="file"
                    accept={INPUT_ACCEPT}
                    className="visually-hidden"
                    onChange={(event) => {
                      open([...event.target.files]);
                      event.target.value = '';
                    }}
                  />
                </label>
              </div>
              <p className="field-hint">{s.privacy}</p>
              <p className="field-hint">{s.rights}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="inpaint" how={s.how} faq={s.faq} />
    </section>
  );
}
