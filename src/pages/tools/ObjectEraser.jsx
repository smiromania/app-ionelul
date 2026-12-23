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

const TOOL = tools.find((tool) => tool.id === 'object-eraser');
/** Worked on at most this size, as in the watermark remover. */
const WORK_MAX = 4096;
const PREVIEW_MAX = 1400;
/** SAM sees 1024 px; a larger copy would only be shrunk again. */
const EMBED_MAX = 1024;
const MAX_UNDO = 3;
const TOOLS = ['select', 'unselect', 'paint', 'erase', 'compare'];
const MODES = ['fill', 'transparent'];
const MARK = '#ff2d55';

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

function blankCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d', { willReadFrequently: true });
  return canvas;
}

/** A 0/1 mask as a canvas, opaque where set. */
function maskCanvas({ mask, width, height }) {
  const canvas = blankCanvas(width, height);
  const image = new ImageData(width, height);
  for (let i = 0; i < mask.length; i++) if (mask[i]) image.data[i * 4 + 3] = 255;
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}

/** `source`'s marks grown by `radius` px: copies shifted around a circle. */
function grown(source, radius) {
  if (radius < 1) return source;
  const out = blankCanvas(source.width, source.height);
  const ctx = out.getContext('2d');
  const steps = Math.max(8, Math.ceil(radius * 2));
  for (let r = radius; r > 0; r -= Math.max(1, radius / 3)) {
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      ctx.drawImage(source, Math.cos(angle) * r, Math.sin(angle) * r);
    }
  }
  ctx.drawImage(source, 0, 0);
  return out;
}

export default function ObjectEraser() {
  const { locale, t } = useI18n();
  const s = t.objectEraser;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { name, type, width, height, previewWidth, previewHeight }
  const [error, setError] = useState(null);
  const [tool, setTool] = useState('select');
  const [mode, setMode] = useState('fill'); // fill: inpaint; transparent: cut to alpha
  const [transparent, setTransparent] = useState(false); // result has alpha holes: force PNG, show checkerboard
  const [brush, setBrush] = useState(30);
  const [grow, setGrow] = useState(6);
  const [split, setSplit] = useState(50);
  const [objects, setObjects] = useState([]); // [{ points: [{ x, y, label }], mask: { mask, width, height } }]
  const [painted, setPainted] = useState(0); // brush strokes, to redraw and enable Erase
  const [status, setStatus] = useState(null); // null | { kind: 'model', pct } | { kind: 'embed' } | { kind: 'select' } | { kind: 'download', model, pct } | { kind: 'work', done, total } | { kind: 'error' }
  useJobActivity(status !== null && status.kind !== 'error');
  const [undoCount, setUndoCount] = useState(0);
  const [saving, setSaving] = useState(false);

  const originalRef = useRef(null);
  const currentRef = useRef(null);
  const historyRef = useRef([]);
  const addRef = useRef(null); // preview-size canvas: brushed in
  const dropRef = useRef(null); // preview-size canvas: brushed out
  const originalView = useRef(null);
  const resultView = useRef(null);
  const maskView = useRef(null);
  const cursorRef = useRef(null);
  const strokeRef = useRef(null);
  const selector = useRef(null);
  const embedded = useRef(null); // promise of the current image's embedding
  const inpainter = useRef(null);

  useEffect(
    () => () => {
      selector.current?.then((made) => made.terminate()).catch(() => {});
      inpainter.current?.terminate();
    },
    [],
  );

  function getSelector() {
    selector.current ??= import('../../tools/sam/client').then(({ createSelector }) =>
      createSelector({ onDownload: ({ loaded, total }) => setStatus({ kind: 'model', pct: Math.round((loaded / total) * 100) }) }),
    );
    return selector.current;
  }

  /** Encodes the current picture for SAM (again after every removal). */
  function embedCurrent() {
    const copy = sizedCanvas(currentRef.current, EMBED_MAX);
    const rgba = copy.getContext('2d').getImageData(0, 0, copy.width, copy.height).data;
    setStatus({ kind: 'embed' });
    const done = getSelector().then((made) => made.embed(copy.width, copy.height, rgba));
    embedded.current = done;
    done.then(
      () => embedded.current === done && setStatus((current) => (current?.kind === 'model' || current?.kind === 'embed' ? null : current)),
      (err) => {
        console.error(err);
        if (embedded.current === done) setStatus({ kind: 'error' });
      },
    );
    return done;
  }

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
      addRef.current = blankCanvas(preview.width, preview.height);
      dropRef.current = blankCanvas(preview.width, preview.height);
      historyRef.current = [];
      setUndoCount(0);
      setTransparent(false);
      setObjects([]);
      setPainted(0);
      setStatus(null);
      setError(null);
      setTool('select');
      setImage({ name: file.name, type: file.type, width: full.width, height: full.height, previewWidth: preview.width, previewHeight: preview.height });
      embedCurrent();
    } catch (err) {
      console.error(err);
      setError(t.imageTools.invalid.replace('{name}', file.name));
    }
  }

  /** Everything selected, at preview size, before growing. */
  function selection() {
    const out = blankCanvas(image.previewWidth, image.previewHeight);
    const ctx = out.getContext('2d');
    for (const object of objects) ctx.drawImage(maskCanvas(object.mask), 0, 0, out.width, out.height);
    ctx.drawImage(addRef.current, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(dropRef.current, 0, 0);
    return out;
  }

  const hasSelection = objects.length > 0 || painted > 0;

  function redrawMarks() {
    const view = maskView.current;
    if (!view || !image) return;
    view.width = image.previewWidth;
    view.height = image.previewHeight;
    const ctx = view.getContext('2d');
    ctx.drawImage(grown(selection(), grow * (image.previewWidth / 1000)), 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = MARK;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.globalCompositeOperation = 'source-over';
    // The clicked points: green for "this", red for "not this".
    const r = Math.max(4, view.width / 180);
    for (const object of objects) {
      for (const point of object.points) {
        ctx.beginPath();
        ctx.arc(point.x * view.width, point.y * view.height, r, 0, Math.PI * 2);
        ctx.fillStyle = point.label ? '#c6ff00' : '#ff2d55';
        ctx.fill();
        ctx.lineWidth = r / 2;
        ctx.strokeStyle = '#000';
        ctx.stroke();
      }
    }
  }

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

  useEffect(redraw, [image]); // eslint-disable-line react-hooks/exhaustive-deps -- full redraw only for a new image
  useEffect(redrawMarks, [objects, painted, grow, image]); // eslint-disable-line react-hooks/exhaustive-deps -- reads refs

  const relative = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  async function select(event) {
    const point = relative(event);
    const extend = event.shiftKey && objects.length > 0;
    let index = objects.length;
    let points = [{ ...point, label: 1 }];
    if (tool === 'unselect') {
      // "Not this" belongs to the object under the click, or the last one.
      if (!objects.length) return;
      index = objects.findIndex(({ mask }) => mask.mask[Math.floor(point.y * mask.height) * mask.width + Math.floor(point.x * mask.width)]);
      if (index < 0) index = objects.length - 1;
      points = [...objects[index].points, { ...point, label: 0 }];
    } else if (extend) {
      index = objects.length - 1;
      points = [...objects[index].points, { ...point, label: 1 }];
    }
    try {
      await embedded.current;
      setStatus({ kind: 'select' });
      const mask = await (await getSelector()).select(points);
      setObjects((current) => {
        const next = [...current];
        next[index] = { points, mask };
        return next;
      });
      setStatus(null);
    } catch (err) {
      console.error(err);
      setStatus({ kind: 'error' });
    }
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
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = image.previewWidth / rect.width;
    const point = { x: (event.clientX - rect.left) * ratio, y: (event.clientY - rect.top) * ratio };
    const from = strokeRef.current ?? point;
    const target = tool === 'erase' ? dropRef.current : addRef.current;
    const other = tool === 'erase' ? addRef.current : dropRef.current;
    for (const [canvas, op] of [
      [target, 'source-over'],
      [other, 'destination-out'],
    ]) {
      const ctx = canvas.getContext('2d');
      ctx.globalCompositeOperation = op;
      ctx.strokeStyle = '#000';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brush * ratio;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(point.x + 0.01, point.y);
      ctx.stroke();
    }
    strokeRef.current = point;
    setPainted((n) => n + 1);
  }

  function clearSelection() {
    setObjects([]);
    for (const canvas of [addRef.current, dropRef.current]) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setPainted(0);
  }

  async function eraseSelected() {
    const current = currentRef.current;
    const { width, height } = current;
    const scaled = blankCanvas(width, height);
    scaled.getContext('2d').drawImage(grown(selection(), grow * (image.previewWidth / 1000)), 0, 0, width, height);
    const alpha = scaled.getContext('2d').getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(width * height);
    let any = false;
    for (let p = 0; p < mask.length; p++) {
      if (alpha[p * 4 + 3] > 0) {
        mask[p] = 1;
        any = true;
      }
    }
    if (!any) return;
    if (mode === 'transparent') {
      // Cut the selection to transparency, feathered by the grown marks' alpha.
      historyRef.current.push(sizedCanvas(current, WORK_MAX));
      if (historyRef.current.length > MAX_UNDO) historyRef.current.shift();
      setUndoCount(historyRef.current.length);
      const ctx = current.getContext('2d');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(scaled, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      setTransparent(true);
      clearSelection();
      redraw();
      embedCurrent();
      return;
    }
    const rgba = current.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
    setStatus({ kind: 'work', done: 0, total: 0 });
    try {
      if (!inpainter.current) {
        const { createInpainter } = await import('../../tools/inpaint/client');
        inpainter.current = createInpainter({
          onDownload: ({ model, loaded, total }) => setStatus({ kind: 'download', model, pct: Math.round((loaded / total) * 100) }),
          onProgress: ({ done, total }) => setStatus({ kind: 'work', done, total }),
        });
      }
      const filled = await inpainter.current.inpaint(width, height, rgba, mask);
      historyRef.current.push(sizedCanvas(current, WORK_MAX));
      if (historyRef.current.length > MAX_UNDO) historyRef.current.shift();
      setUndoCount(historyRef.current.length);
      current.getContext('2d').putImageData(new ImageData(filled, width, height), 0, 0);
      clearSelection();
      setStatus(null);
      redraw();
      embedCurrent();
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
    clearSelection();
    redraw();
    embedCurrent();
  }

  function startOver() {
    currentRef.current.getContext('2d').clearRect(0, 0, currentRef.current.width, currentRef.current.height);
    currentRef.current.getContext('2d').drawImage(originalRef.current, 0, 0);
    historyRef.current = [];
    setUndoCount(0);
    setTransparent(false);
    clearSelection();
    redraw();
    embedCurrent();
  }

  async function download() {
    setSaving(true);
    try {
      const type = transparent ? 'image/png' : image.type === 'image/png' || image.type === 'image/webp' ? image.type : 'image/jpeg';
      const blob = await canvasToBlob(currentRef.current, type, 0.92);
      const ext = { 'image/png': 'png', 'image/webp': 'webp' }[type] ?? 'jpg';
      saveBlob(blob, `${image.name.replace(/\.[^.]+$/, '')}-erased.${ext}`);
    } finally {
      setSaving(false);
    }
  }

  const working = status?.kind === 'work' || status?.kind === 'download';
  const thinking = status?.kind === 'model' || status?.kind === 'embed' || status?.kind === 'select';
  const statusText = {
    model: status?.pct !== undefined && s.modelDownloading.replace('{pct}', status.pct),
    embed: s.preparing,
    select: s.selecting,
    download: status?.pct !== undefined && (status.model === 'lama' ? s.downloadingLarge : s.downloading).replace('{pct}', status.pct),
    work: status?.total > 1 ? s.workingParts.replace('{done}', status.done).replace('{total}', status.total) : s.working,
    error: s.error,
  }[status?.kind];
  const painting = tool === 'paint' || tool === 'erase';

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
              className={`bgr-stage wmr-stage${tool === 'compare' ? '' : ' bgr-stage--paint'}${tool === 'select' || tool === 'unselect' ? ' oer-stage--click' : ''}${transparent ? ' oer-stage--cut' : ''}`}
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
                  data-testid="oer-stage"
                  onPointerDown={(event) => {
                    if (working) return;
                    if (painting) {
                      event.currentTarget.setPointerCapture(event.pointerId);
                      strokeRef.current = null;
                      paintTo(event);
                    } else if (status?.kind !== 'select') select(event);
                  }}
                  onPointerMove={(event) => {
                    if (!painting) return;
                    moveCursor(event);
                    if (strokeRef.current) paintTo(event);
                  }}
                  onPointerUp={() => (strokeRef.current = null)}
                  onPointerCancel={() => (strokeRef.current = null)}
                  onPointerLeave={() => {
                    if (cursorRef.current) cursorRef.current.style.display = 'none';
                  }}
                >
                  {painting && <span ref={cursorRef} className="bgr-stage__cursor" style={{ width: brush, height: brush }} aria-hidden="true" />}
                </div>
              )}
              {(working || thinking) && statusText && (
                <div className="wmr-stage__busy" role="status">
                  <TbLoader2 className="spin" aria-hidden="true" /> {statusText}
                </div>
              )}
            </PreviewDock>
            <p className="field-hint">{s.hints[tool]}</p>
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.selectHeading}</legend>
              <div className="segmented segmented--wrap oer-tools" role="radiogroup" aria-label={s.selectHeading}>
                {TOOLS.map((key) => (
                  <label key={key} className={tool === key ? 'active' : ''}>
                    <input type="radio" name="oer-tool" value={key} checked={tool === key} onChange={() => setTool(key)} className="visually-hidden" />
                    {s.tools[key]}
                  </label>
                ))}
              </div>
              {painting && <RangeField label={s.size} value={brush} min={5} max={120} unit=" px" onChange={setBrush} />}
              <RangeField label={s.grow} hint={s.growHint} value={grow} min={0} max={30} onChange={setGrow} />
              <div className="range-field">
                <span className="field-label">{s.removeMode}</span>
                <div className="segmented segmented--wrap oer-modes" role="radiogroup" aria-label={s.removeMode}>
                  {MODES.map((key) => (
                    <label key={key} className={mode === key ? 'active' : ''}>
                      <input type="radio" name="oer-mode" value={key} checked={mode === key} onChange={() => setMode(key)} className="visually-hidden" />
                      {s.modes[key]}
                    </label>
                  ))}
                </div>
                <small className="field-hint">{s.modeHint[mode]}</small>
              </div>
              <div className="text-btn-row">
                <button type="button" className="text-btn" onClick={() => setObjects((current) => current.slice(0, -1))} disabled={!objects.length || working}>
                  <TbArrowBackUp aria-hidden="true" /> {s.undoObject}
                </button>
                <button type="button" className="text-btn" onClick={clearSelection} disabled={!hasSelection || working}>
                  <TbEraser aria-hidden="true" /> {s.clear}
                </button>
              </div>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={eraseSelected} disabled={!hasSelection || working || thinking}>
                  {working ? <TbLoader2 className="spin" aria-hidden="true" /> : <TbWand aria-hidden="true" />} {s.run}
                </button>
              </div>
              {status?.kind === 'error' ? (
                <p className="form-status form-status--error" role="status">
                  {s.error}
                </p>
              ) : (
                <p className="field-hint">{hasSelection ? s.ready.replace('{n}', objects.length) : s.nothingSelected}</p>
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
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="objectEraser" how={s.how} faq={s.faq} />
    </section>
  );
}
