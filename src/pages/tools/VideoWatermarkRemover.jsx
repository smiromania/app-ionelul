import { useEffect, useRef, useState } from 'react';
import { TbArrowBackUp, TbCut, TbDownload, TbEraser, TbFocus2, TbLoader2, TbPlayerStop, TbScan, TbTrash, TbVideo, TbX } from 'react-icons/tb';
import JobPip from '../../components/tool/JobPip';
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
import { formatBytes, saveBlob } from '../../tools/image/codecs';
import { VIDEO_ACCEPT } from '../../tools/media/convert';
import { offsetAt } from '../../tools/video-watermark/track';

const TOOL = tools.find((tool) => tool.id === 'video-watermark-remover');
const TOOLS = ['box', 'paint', 'erase', 'compare'];
const METHODS = ['smooth', 'blur', 'ai'];
/** The marks are drawn on, and the frame shown at, this width. */
const PREVIEW_MAX = 960;
const MAX_MARK_UNDO = 10;
const MARK_COLOR = '#ff2d55';
/** Shortest stretch of the timeline a new area can start. */
const MIN_SEGMENT = 0.1;

const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

function blankMask(width, height) {
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  // Read back on every stroke (undo, "anything marked?"): keep it in memory, not on the GPU.
  mask.getContext('2d', { willReadFrequently: true });
  return mask;
}

/** The marks on `canvas` scaled to `width` × `height`, as a 0/1 mask. */
function maskAt(canvas, width, height) {
  const scaled = document.createElement('canvas');
  scaled.width = width;
  scaled.height = height;
  const ctx = scaled.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, width, height);
  const alpha = ctx.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  for (let p = 0; p < mask.length; p++) mask[p] = alpha[p * 4 + 3] > 0 ? 1 : 0;
  return mask;
}

function hasMarks(mask) {
  const { data } = mask.getContext('2d').getImageData(0, 0, mask.width, mask.height);
  for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
  return false;
}

export default function VideoWatermarkRemover() {
  const { locale, t } = useI18n();
  const s = t.videoWatermarkRemover;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { file, name, info, previewWidth, previewHeight }
  const [error, setError] = useState(null);
  const [time, setTime] = useState(0);
  const [tool, setTool] = useState('box');
  const [brush, setBrush] = useState(24);
  const [split, setSplit] = useState(50);
  const [method, setMethod] = useState('smooth');
  const [blur, setBlur] = useState(50);
  const [range, setRange] = useState({ start: 0, end: 0 });
  // Stretches of the timeline, by start: each with its marks (a preview-size canvas) and, once tracked, their path.
  const [segments, setSegments] = useState([]); // [{ start, mask, track, found, total }]
  const [marked, setMarked] = useState(false);
  const [markUndoCount, setMarkUndoCount] = useState(0);
  const [detect, setDetect] = useState(null); // null | 'working' | 'found' | 'check' | 'none'
  const [tracking, setTracking] = useState(null); // null | { share } while following the watermark | { error }
  const [model, setModel] = useState(null); // null | { pct } while the AI model downloads
  const [previewing, setPreviewing] = useState(false);
  useJobActivity(model !== null || detect === 'working' || (tracking !== null && !tracking.error));
  const [job, setJob] = useState(null); // { share, frames } while exporting
  const [result, setResult] = useState(null); // { blob, url, ext }

  const markHistoryRef = useRef([]); // [{ mask, data }]
  const originalView = useRef(null);
  const resultView = useRef(null);
  const maskView = useRef(null);
  const cursorRef = useRef(null);
  const strokeRef = useRef(null); // { from, start, snapshot, shift } while drawing
  const inpainter = useRef(null);
  const exportRef = useRef(null);
  const previewRun = useRef(0);

  const index = segments.reduce((found, segment, i) => (segment.start <= time + 1e-6 ? i : found), 0);
  const segment = segments[index];
  const duration = video ? video.info.duration : 0;
  const segmentEnd = segments[index + 1]?.start ?? duration;

  useEffect(
    () => () => {
      inpainter.current?.then((made) => made.terminate()).catch(() => {});
      exportRef.current?.cancel();
    },
    [],
  );
  useEffect(() => () => video?.info.dispose(), [video]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  async function load([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const { openVideo } = await import('../../tools/video-watermark/video');
      const info = await openVideo(file);
      if (!info?.decodable) {
        setError(info ? s.undecodable : s.unreadable);
        return;
      }
      const scale = Math.min(1, PREVIEW_MAX / info.width);
      const previewWidth = Math.max(2, Math.round(info.width * scale));
      const previewHeight = Math.max(2, Math.round(info.height * scale));
      markHistoryRef.current = [];
      setSegments([{ start: 0, mask: blankMask(previewWidth, previewHeight), track: null }]);
      setMarkUndoCount(0);
      setMarked(false);
      setDetect(null);
      setTracking(null);
      setTool('box');
      setTime(0);
      setRange({ start: 0, end: info.duration });
      setVideo({ file, name: file.name.replace(/\.[^.]+$/, ''), info, previewWidth, previewHeight });
    } catch (loadError) {
      console.error(loadError);
      setError(s.unreadable);
    }
  }

  /** Where the current area's marks sit at `time`, in preview pixels. */
  function shiftNow() {
    if (!segment || !video) return { x: 0, y: 0 };
    const { dx, dy } = offsetAt(segment.track, time);
    return { x: dx * video.previewWidth, y: dy * video.previewHeight };
  }

  // The frame at `time`, drawn under the marks.
  useEffect(() => {
    if (!video) return undefined;
    let alive = true;
    video.info
      .frameAt(time, video.previewWidth)
      .then((frame) => {
        const view = originalView.current;
        if (!alive || !frame || !view) return;
        view.width = video.previewWidth;
        view.height = video.previewHeight;
        view.getContext('2d').drawImage(frame, 0, 0, view.width, view.height);
      })
      .catch((frameError) => console.error(frameError));
    return () => {
      alive = false;
    };
  }, [video, time]);

  // The current area's marks, where its track puts them at this time.
  useEffect(redrawMarks);

  function redrawMarks() {
    const view = maskView.current;
    if (!view || !segment) return;
    view.width = segment.mask.width;
    view.height = segment.mask.height;
    const { x, y } = shiftNow();
    view.getContext('2d').drawImage(segment.mask, x, y);
  }

  function getInpainter() {
    inpainter.current ??= Promise.all([import('../../tools/inpaint/client'), import('../../tools/device')]).then(([{ createInpaintPool }, { parallelism }]) => {
      const { workers, threads } = parallelism();
      return createInpaintPool({ size: workers, threads, onDownload: ({ loaded, total }) => setModel(loaded < total ? { pct: Math.round((loaded / total) * 100) } : null) });
    });
    return inpainter.current;
  }

  /** Every area's marks at `width` × `height`, for createSegmentRenderer. */
  const segmentsAt = (width, height) => segments.map(({ start, mask, track }) => ({ start, track, mask: maskAt(mask, width, height) }));

  // Before / after: the shown frame through the same chain as the export, at preview size.
  useEffect(() => {
    if (!video || tool !== 'compare') return undefined;
    let alive = true;
    const run = ++previewRun.current;
    (async () => {
      try {
        const { createSegmentRenderer } = await import('../../tools/video-watermark/video');
        if (!alive) return;
        setPreviewing(true);
        const { previewWidth: width, previewHeight: height } = video;
        const renderer = createSegmentRenderer({ width, height, segments: segmentsAt(width, height), method, blur, inpainter: method === 'ai' ? await getInpainter() : null });
        const frame = await video.info.frameAt(time, width);
        if (!alive || !frame) return;
        const out = await renderer.render((ctx) => ctx.drawImage(frame, 0, 0, width, height), time);
        const view = resultView.current;
        if (!alive || !view) return;
        view.width = width;
        view.height = height;
        view.getContext('2d').drawImage(out, 0, 0);
      } catch (previewError) {
        console.error(previewError);
        if (alive) setError(s.error);
      } finally {
        // Only the latest preview clears the spinner; an earlier one may finish after it started.
        if (previewRun.current === run) setPreviewing(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- getInpainter and segmentsAt only read refs and `segments`
  }, [video, tool, method, blur, time, segments]);

  function toPreview(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = video.previewWidth / rect.width;
    return { x: (event.clientX - rect.left) * ratio, y: (event.clientY - rect.top) * (video.previewHeight / rect.height), ratio };
  }

  function moveCursor(event) {
    const cursor = cursorRef.current;
    if (!cursor) return;
    const rect = event.currentTarget.getBoundingClientRect();
    cursor.style.display = tool === 'box' ? 'none' : 'block';
    cursor.style.left = `${event.clientX - rect.left}px`;
    cursor.style.top = `${event.clientY - rect.top}px`;
  }

  function drawTo(event) {
    const stroke = strokeRef.current;
    const raw = toPreview(event);
    // The marks are kept where the area sits at its start; drawing on a moved area moves the stroke back.
    const point = { x: raw.x - stroke.shift.x, y: raw.y - stroke.shift.y, ratio: raw.ratio };
    const ctx = segment.mask.getContext('2d');
    ctx.fillStyle = MARK_COLOR;
    ctx.strokeStyle = MARK_COLOR;
    if (tool === 'box') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.putImageData(stroke.snapshot, 0, 0);
      const { x, y } = stroke.start;
      ctx.fillRect(Math.min(x, point.x), Math.min(y, point.y), Math.abs(point.x - x), Math.abs(point.y - y));
    } else {
      const from = stroke.from ?? point;
      ctx.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brush * point.ratio;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(point.x + 0.01, point.y);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    stroke.from = point;
    redrawMarks();
  }

  function pushMarkHistory(mask = segment.mask) {
    const snapshot = mask.getContext('2d').getImageData(0, 0, mask.width, mask.height);
    markHistoryRef.current.push({ mask, data: snapshot });
    if (markHistoryRef.current.length > MAX_MARK_UNDO) markHistoryRef.current.shift();
    setMarkUndoCount(markHistoryRef.current.length);
    return snapshot;
  }

  const anyMarks = (list = segments) => list.some(({ mask }) => hasMarks(mask));

  function beginStroke(event) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const snapshot = pushMarkHistory();
    const shift = shiftNow();
    const raw = toPreview(event);
    strokeRef.current = { from: null, start: { x: raw.x - shift.x, y: raw.y - shift.y }, snapshot, shift };
    drawTo(event);
  }

  function endStroke() {
    if (!strokeRef.current) return;
    strokeRef.current = null;
    setMarked(anyMarks());
    setResult(null);
  }

  function undoMark() {
    const step = markHistoryRef.current.pop();
    if (!step) return;
    step.mask.getContext('2d').putImageData(step.data, 0, 0);
    setMarkUndoCount(markHistoryRef.current.length);
    setMarked(anyMarks());
    redrawMarks();
  }

  function clearMarks() {
    pushMarkHistory();
    segment.mask.getContext('2d').clearRect(0, 0, segment.mask.width, segment.mask.height);
    setMarked(anyMarks());
    setDetect(null);
    redrawMarks();
  }

  /** The current area's marks moved to where its track has them now, with the track dropped. */
  function settle(list, i) {
    const current = list[i];
    if (!current.track) return list;
    const { dx, dy } = offsetAt(current.track, time);
    const mask = blankMask(current.mask.width, current.mask.height);
    mask.getContext('2d').drawImage(current.mask, dx * current.mask.width, dy * current.mask.height);
    return list.map((item, k) => (k === i ? { start: item.start, mask, track: null } : item));
  }

  function splitHere() {
    if (time - segment.start < MIN_SEGMENT || segmentEnd - time < MIN_SEGMENT) return;
    const { dx, dy } = offsetAt(segment.track, time);
    const mask = blankMask(segment.mask.width, segment.mask.height);
    mask.getContext('2d').drawImage(segment.mask, dx * mask.width, dy * mask.height);
    const next = [...segments.slice(0, index + 1), { start: time, mask, track: null }, ...segments.slice(index + 1)];
    markHistoryRef.current = [];
    setMarkUndoCount(0);
    setSegments(next);
    setResult(null);
  }

  function removeSegment() {
    if (index === 0) return;
    const next = segments.filter((_, i) => i !== index);
    markHistoryRef.current = [];
    setMarkUndoCount(0);
    setSegments(next);
    setMarked(anyMarks(next));
    setResult(null);
  }

  async function trackHere() {
    const list = settle(segments, index);
    const current = list[index];
    setSegments(list);
    if (!hasMarks(current.mask)) return;
    setTracking({ share: 0 });
    try {
      const { trackArea } = await import('../../tools/video-watermark/video');
      const edges = await video.info.edges((share) => setTracking({ share }));
      const followed = trackArea(edges, maskAt(current.mask, edges.width, edges.height), time, current.start, segmentEnd);
      if (!followed) {
        setTracking({ error: true });
        return;
      }
      setSegments((now) => now.map((item) => (item === current ? { ...item, track: followed.track, found: followed.found, total: followed.total } : item)));
      setTracking(null);
      setResult(null);
    } catch (trackError) {
      console.error(trackError);
      setTracking({ error: true });
    }
  }

  function stopTracking() {
    setSegments(settle(segments, index));
    setResult(null);
  }

  async function detectWatermark() {
    setDetect('working');
    try {
      const found = await video.info.detect();
      if (!found.share) {
        setDetect('none');
        return;
      }
      const image = new ImageData(found.width, found.height);
      for (let p = 0; p < found.mask.length; p++) {
        if (!found.mask[p]) continue;
        image.data.set([255, 45, 85, 255], p * 4);
      }
      const small = document.createElement('canvas');
      small.width = found.width;
      small.height = found.height;
      small.getContext('2d').putImageData(image, 0, 0);
      // Found positions are where the watermark is now: the area loses any track it had.
      const list = settle(segments, index);
      const current = list[index];
      pushMarkHistory(current.mask);
      current.mask.getContext('2d').drawImage(small, 0, 0, current.mask.width, current.mask.height);
      setSegments(list);
      setMarked(true);
      setTool('box');
      // Over a fifth of the frame is more than a watermark: likely parts of a still scene too.
      setDetect(found.share > 0.2 ? 'check' : 'found');
    } catch (detectError) {
      console.error(detectError);
      setDetect('none');
    }
  }

  async function exportVideo() {
    setResult(null);
    setError(null);
    setJob({ share: 0, frames: 0 });
    try {
      const { createSegmentRenderer, prepareExport } = await import('../../tools/video-watermark/video');
      const { width, height } = video.info;
      const renderer = createSegmentRenderer({ width, height, segments: segmentsAt(width, height), method, blur, inpainter: method === 'ai' ? await getInpainter() : null });
      const trim = range.start > 0 || range.end < video.info.duration ? { start: range.start, end: range.end } : undefined;
      const run = await prepareExport(video.file, {
        renderer,
        trim,
        onProgress: (share) => setJob((current) => current && { ...current, share }),
        onFrame: (frames) => setJob((current) => current && { ...current, frames }),
      });
      exportRef.current = run;
      const { blob, ext } = await run.run();
      setResult({ blob, ext, url: URL.createObjectURL(blob) });
    } catch (exportError) {
      if (!/cancel/i.test(String(exportError?.message ?? exportError))) {
        console.error(exportError);
        setError(exportError?.code === 'unsupported' ? s.noEncoder : s.error);
      }
    } finally {
      exportRef.current = null;
      setJob(null);
    }
  }

  const setStart = (value) => setRange((current) => ({ start: Math.min(value, current.end - 0.1), end: current.end }));
  const setEnd = (value) => setRange((current) => ({ start: current.start, end: Math.max(value, current.start + 0.1) }));
  const busy = job !== null || Boolean(tracking && !tracking.error);
  const seconds = Math.max(0, range.end - range.start);
  const shownDuration = Number(duration.toFixed(1));
  const canSplit = segment && time - segment.start >= MIN_SEGMENT && segmentEnd - time >= MIN_SEGMENT;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <FileDrop onFiles={load} accept={VIDEO_ACCEPT} title={s.drop} hint={s.dropHint} formats={s.formats} icon={TbVideo} error={error ?? undefined} />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <div className="bgr-stage-wrap vwr-stage-wrap">
              <PreviewDock
                className={`bgr-stage wmr-stage vwr-stage${tool === 'compare' ? '' : ' bgr-stage--paint'}`}
                style={{ '--split': `${split}%`, '--aspect': video.previewWidth / video.previewHeight, aspectRatio: `${video.previewWidth} / ${video.previewHeight}` }}
              >
                <canvas ref={originalView} className="bgr-stage__original" aria-label={s.view.original} />
                <canvas ref={resultView} className="bgr-stage__result" data-dock aria-label={s.view.result} hidden={tool !== 'compare'} />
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
                    className={`bgr-stage__paint${tool === 'box' ? ' vwr-stage__box' : ''}`}
                    data-testid="vwr-paint"
                    onPointerDown={(event) => !busy && beginStroke(event)}
                    onPointerMove={(event) => {
                      moveCursor(event);
                      if (strokeRef.current) drawTo(event);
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
                {(model || previewing || detect === 'working' || (tracking && !tracking.error)) && (
                  <div className="wmr-stage__busy" role="status">
                    <TbLoader2 className="spin" aria-hidden="true" />{' '}
                    {model
                      ? s.downloading.replace('{pct}', model.pct)
                      : tracking && !tracking.error
                        ? s.tracking.replace('{pct}', Math.round(tracking.share * 100))
                        : detect === 'working'
                          ? s.detecting
                          : s.previewing}
                  </div>
                )}
              </PreviewDock>
              <RangeField label={s.frame} value={Number(time.toFixed(1))} min={0} max={shownDuration} step={0.1} unit=" s" onChange={setTime} />
              <div className="vwr-timeline" role="group" aria-label={s.timeline}>
                {segments.map((item, i) => {
                  const end = segments[i + 1]?.start ?? duration;
                  return (
                    <button
                      key={item.start}
                      type="button"
                      className={`vwr-timeline__part${i === index ? ' active' : ''}${item.track ? ' vwr-timeline__part--tracked' : ''}`}
                      style={{ left: `${(item.start / duration) * 100}%`, width: `${((end - item.start) / duration) * 100}%` }}
                      onClick={() => setTime(item.start)}
                      aria-pressed={i === index}
                      aria-label={s.part.replace('{n}', i + 1).replace('{from}', clock(item.start)).replace('{to}', clock(end))}
                    >
                      {clock(item.start)}
                    </button>
                  );
                })}
                <span className="vwr-timeline__head" style={{ left: `${(time / duration) * 100}%` }} aria-hidden="true" />
              </div>
              <div className="tool-actions vwr-timeline-actions">
                <button type="button" className="contact-btn" onClick={splitHere} disabled={busy || !canSplit}>
                  <TbCut aria-hidden="true" /> {s.splitHere.replace('{time}', clock(time))}
                </button>
                {index > 0 && (
                  <button type="button" className="social-btn" onClick={removeSegment} disabled={busy}>
                    <TbTrash aria-hidden="true" /> {s.removePart}
                  </button>
                )}
              </div>
              <p className="field-hint">{s.hints[tool]}</p>
              <details className="vwr-guide" open>
                <summary>{s.guide.title}</summary>
                <ol>
                  {s.guide.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </details>
            </div>

            {result && (
              <div className="field">
                <span className="rx-title">{s.result}</span>
                <div className="vbg-result">
                  <video src={result.url} controls playsInline loop className="sr-video" />
                </div>
                <div className="tool-actions">
                  <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${video.name}-clean.${result.ext}`)}>
                    <TbDownload aria-hidden="true" /> {s.download.replace('{size}', formatBytes(result.blob.size))}
                  </button>
                </div>
              </div>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.markHeading}</legend>
              <div className="segmented segmented--wrap" role="radiogroup" aria-label={s.markHeading}>
                {TOOLS.map((key) => (
                  <label key={key} className={tool === key ? 'active' : ''}>
                    <input type="radio" name="vwr-tool" value={key} checked={tool === key} onChange={() => setTool(key)} className="visually-hidden" />
                    {s.tools[key]}
                  </label>
                ))}
              </div>
              {(tool === 'paint' || tool === 'erase') && <RangeField label={s.size} value={brush} min={4} max={120} unit=" px" onChange={setBrush} />}
              <button type="button" className="social-btn" onClick={detectWatermark} disabled={busy || detect === 'working'}>
                {detect === 'working' ? <TbLoader2 className="spin" aria-hidden="true" /> : <TbScan aria-hidden="true" />} {s.detect}
              </button>
              {detect && detect !== 'working' && (
                <p className={detect === 'found' ? 'field-hint' : 'field-hint up-warn'} role="status">
                  {s.detected[detect]}
                </p>
              )}
              <div className="text-btn-row">
                <button type="button" className="text-btn" onClick={undoMark} disabled={!markUndoCount || busy}>
                  <TbArrowBackUp aria-hidden="true" /> {s.undoMark}
                </button>
                <button type="button" className="text-btn" onClick={clearMarks} disabled={!marked || busy}>
                  <TbEraser aria-hidden="true" /> {s.clearMarks}
                </button>
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.movesHeading}</legend>
              <p className="field-hint">{s.partNow.replace('{n}', index + 1).replace('{count}', segments.length).replace('{from}', clock(segment.start)).replace('{to}', clock(segmentEnd))}</p>
              <button type="button" className="social-btn" onClick={trackHere} disabled={busy || !marked}>
                {tracking && !tracking.error ? <TbLoader2 className="spin" aria-hidden="true" /> : <TbFocus2 aria-hidden="true" />} {s.track}
              </button>
              {segment.track && (
                <p className="field-hint" role="status">
                  {s.tracked.replace('{found}', segment.found).replace('{total}', segment.total)}
                </p>
              )}
              {tracking?.error && (
                <p className="field-hint up-warn" role="status">
                  {s.trackError}
                </p>
              )}
              {segment.track && (
                <div className="text-btn-row">
                  <button type="button" className="text-btn" onClick={stopTracking} disabled={busy}>
                    <TbX aria-hidden="true" /> {s.stopTracking}
                  </button>
                </div>
              )}
              <small className="field-hint">{s.movesHint}</small>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.methodHeading}</legend>
              <div className="up-models" role="radiogroup" aria-label={s.methodHeading}>
                {METHODS.map((key) => (
                  <label key={key} className={`up-model${method === key ? ' active' : ''}`}>
                    <input type="radio" name="vwr-method" className="visually-hidden" checked={method === key} disabled={busy} onChange={() => setMethod(key)} />
                    <strong>{s.methods[key].name}</strong>
                    <span>{s.methods[key].text}</span>
                  </label>
                ))}
              </div>
              {method === 'blur' && <RangeField label={s.blur} value={blur} min={10} max={100} onChange={setBlur} />}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.exportHeading}</legend>
              <RangeField label={s.start} value={Number(range.start.toFixed(1))} min={0} max={shownDuration} step={0.1} unit=" s" onChange={setStart} />
              <RangeField label={s.end} value={Number(range.end.toFixed(1))} min={0} max={shownDuration} step={0.1} unit=" s" onChange={setEnd} />
              <p className="field-hint">
                {s.summary
                  .replace('{length}', clock(seconds))
                  .replace('{frames}', Math.round(seconds * video.info.fps))
                  .replace('{w}', video.info.width)
                  .replace('{h}', video.info.height)}
              </p>
              {method === 'ai' && seconds > 20 && !busy && <p className="field-hint up-warn">{s.slow}</p>}

              {job ? (
                <div className="up-progress" role="status">
                  <div className="wc-bar">
                    <span style={{ width: `${Math.max(2, job.share * 100)}%` }} />
                  </div>
                  <p className="field-hint">{s.working.replace('{pct}', Math.round(job.share * 100)).replace('{frames}', job.frames)}</p>
                  <div className="tool-actions">
                    <button type="button" className="social-btn" onClick={() => exportRef.current?.cancel()}>
                      <TbPlayerStop aria-hidden="true" /> {s.stop}
                    </button>
                    <JobPip value={job.share} text={s.working.replace('{pct}', Math.round(job.share * 100)).replace('{frames}', job.frames)} />
                  </div>
                </div>
              ) : (
                <button type="button" className="contact-btn" onClick={exportVideo} disabled={!marked || busy}>
                  <TbVideo aria-hidden="true" /> {s.run}
                </button>
              )}
              {!marked && !busy && <p className="field-hint">{s.nothingMarked}</p>}
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className="text-btn"
                disabled={busy}
                onClick={() => {
                  setVideo(null);
                  setResult(null);
                }}
              >
                {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
              <p className="field-hint">{s.rights}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="videoWatermark" how={s.how} faq={s.faq} />
    </section>
  );
}
