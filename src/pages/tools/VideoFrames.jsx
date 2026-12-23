import { useEffect, useRef, useState } from 'react';
import { TbCamera, TbDownload, TbFileZip, TbLoader2, TbPhotoDown, TbPlayerStop, TbVideo } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { formatBytes, saveBlob } from '../../tools/image/codecs';
import { VIDEO_ACCEPT } from '../../tools/media/convert';
import { clock, plannedCount, plannedTimes, stamp } from '../../tools/media/frames';

const TOOL = tools.find((tool) => tool.id === 'video-frame-extractor');
const MODES = ['interval', 'count', 'scenes', 'all'];
const FORMATS = { png: ['image/png', 'png'], jpeg: ['image/jpeg', 'jpg'], webp: ['image/webp', 'webp'] };
const SIZES = [0, 1920, 1280, 640];
/** Frames kept in memory at once; each is a compressed image, a few hundred KB. */
const MAX_FRAMES = 500;

/** Scene sensitivity 1-100 as the mean brightness change (0-255) that counts as a cut. */
const sceneThreshold = (sensitivity) => 60 - sensitivity * 0.55;

export default function VideoFrames() {
  const { locale, t } = useI18n();
  const s = t.videoFrames;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { url, name, duration, start, width, height, fps }
  const [error, setError] = useState(null);
  const [mode, setMode] = useState('interval');
  const [every, setEvery] = useState(1);
  const [count, setCount] = useState(12);
  const [sensitivity, setSensitivity] = useState(50);
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [format, setFormat] = useState('jpeg');
  const [size, setSize] = useState(0);
  const [frames, setFrames] = useState([]); // [{ time, blob, url }]
  const [progress, setProgress] = useState(null); // { stage: 'scan' | 'extract', done, total }
  const [zipping, setZipping] = useState(false);
  useJobActivity(progress !== null || zipping);
  const videoRef = useRef(null);
  const handleRef = useRef(null); // the opened mediabunny input and track
  const abortRef = useRef(null);
  const framesRef = useRef([]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      handleRef.current?.input.dispose();
      for (const frame of framesRef.current) URL.revokeObjectURL(frame.url);
    },
    [],
  );
  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);

  function clearFrames() {
    for (const frame of framesRef.current) URL.revokeObjectURL(frame.url);
    framesRef.current = [];
    setFrames([]);
  }

  async function load([file]) {
    if (!file) return;
    setError(null);
    abortRef.current?.abort();
    clearFrames();
    try {
      const { openVideo } = await import('../../tools/media/frames');
      const opened = await openVideo(file);
      if (!opened?.decodable) {
        opened?.input?.dispose();
        setError(opened ? s.undecodable : s.unreadable);
        return;
      }
      handleRef.current?.input.dispose();
      handleRef.current = opened;
      setVideo({ url: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, ''), duration: opened.duration, start: opened.start, width: opened.width, height: opened.height, fps: opened.fps });
      setRange({ start: Math.max(0, opened.start), end: opened.duration });
    } catch (loadError) {
      console.error(loadError);
      setError(s.unreadable);
    }
  }

  const options = { mode, start: range.start, end: range.end, every, count, fps: video?.fps ?? 30 };
  const planned = video ? plannedCount(options) : 0;
  const tooMany = planned !== null && planned > MAX_FRAMES;
  const outWidth = video && size && size < video.width ? size : video?.width;
  const outHeight = video ? Math.round((video.height / video.width) * outWidth) : 0;

  async function keep(canvas, time) {
    const { frameBlob } = await import('../../tools/media/frames');
    const [mime] = FORMATS[format];
    const blob = await frameBlob(canvas, mime, format === 'png' ? undefined : 0.92);
    const frame = { time, blob, url: URL.createObjectURL(blob) };
    framesRef.current = [...framesRef.current, frame];
    setFrames(framesRef.current);
  }

  async function extract() {
    const handle = handleRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    clearFrames();
    setError(null);
    try {
      const { extractFrames, sceneTimes } = await import('../../tools/media/frames');
      let times;
      if (mode === 'scenes') {
        setProgress({ stage: 'scan', done: 0, total: 100 });
        times = await sceneTimes(handle, {
          start: range.start,
          end: range.end,
          threshold: sceneThreshold(sensitivity),
          max: MAX_FRAMES,
          signal: controller.signal,
          onProgress: (share) => setProgress({ stage: 'scan', done: Math.round(share * 100), total: 100 }),
        });
      } else times = plannedTimes(options, MAX_FRAMES);
      let done = 0;
      setProgress({ stage: 'extract', done, total: times.length });
      await extractFrames(handle, times, {
        width: outWidth,
        signal: controller.signal,
        onFrame: async (canvas, time) => {
          await keep(canvas, time);
          setProgress({ stage: 'extract', done: ++done, total: times.length });
        },
      });
    } catch (extractError) {
      console.error(extractError);
      setError(s.error);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProgress(null);
    }
  }

  async function grabCurrent() {
    const element = videoRef.current;
    if (!element) return;
    const { extractFrames } = await import('../../tools/media/frames');
    await extractFrames(handleRef.current, [Math.max(video.start, element.currentTime)], { width: outWidth, onFrame: keep });
  }

  const name = (frame) => `${video.name}-${stamp(frame.time)}.${FORMATS[format][1]}`;

  async function downloadZip() {
    setZipping(true);
    try {
      const { zipSync } = await import('fflate');
      const files = {};
      for (const frame of frames) files[name(frame)] = new Uint8Array(await frame.blob.arrayBuffer());
      // Images are already compressed: storing them is as small and much faster.
      saveBlob(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), `${video.name}-frames.zip`);
    } finally {
      setZipping(false);
    }
  }

  const total = frames.reduce((sum, frame) => sum + frame.blob.size, 0);
  const busy = progress !== null;
  const setStart = (value) => setRange((current) => ({ start: Math.min(value, current.end - 0.1), end: current.end }));
  const setEnd = (value) => setRange((current) => ({ start: current.start, end: Math.max(value, current.start + 0.1) }));
  const maxTime = video ? Number(video.duration.toFixed(1)) : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <FileDrop onFiles={load} accept={VIDEO_ACCEPT} title={s.drop} hint={s.dropHint} formats={s.formats} icon={TbVideo} error={error ?? undefined} />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <video ref={videoRef} src={video.url} controls playsInline muted className="sr-video" />
            <div className="tool-actions">
              <button type="button" className="social-btn" onClick={grabCurrent} disabled={busy}>
                <TbCamera aria-hidden="true" /> {s.grab}
              </button>
              <button type="button" className="social-btn" onClick={() => setStart(videoRef.current.currentTime)} disabled={busy}>
                {s.startHere}
              </button>
              <button type="button" className="social-btn" onClick={() => setEnd(videoRef.current.currentTime)} disabled={busy}>
                {s.endHere}
              </button>
            </div>

            {frames.length > 0 && (
              <div className="field">
                <div className="vf-head">
                  <span className="rx-title">{s.frames.replace('{n}', frames.length).replace('{size}', formatBytes(total))}</span>
                  <button type="button" className="contact-btn" onClick={downloadZip} disabled={busy || zipping}>
                    {zipping ? <TbLoader2 className="spin" aria-hidden="true" /> : <TbFileZip aria-hidden="true" />} {s.downloadZip}
                  </button>
                </div>
                <ul className="vf-grid">
                  {frames.map((frame) => (
                    <li key={`${frame.time}-${frame.url}`}>
                      <button type="button" className="vf-frame" onClick={() => saveBlob(frame.blob, name(frame))} title={s.downloadOne}>
                        <img src={frame.url} alt={s.frameAlt.replace('{time}', clock(frame.time))} loading="lazy" />
                        <span>
                          {clock(frame.time)} <TbPhotoDown aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.which}</legend>
              <div className="segmented segmented--wrap vf-modes" role="radiogroup" aria-label={s.which}>
                {MODES.map((key) => (
                  <label key={key} className={mode === key ? 'active' : ''}>
                    <input type="radio" name="vf-mode" value={key} checked={mode === key} onChange={() => setMode(key)} className="visually-hidden" disabled={busy} />
                    {s.modes[key]}
                  </label>
                ))}
              </div>
              {mode === 'interval' && <RangeField label={s.every} value={every} min={0.1} max={60} step={0.1} unit=" s" onChange={setEvery} />}
              {mode === 'count' && <RangeField label={s.count} value={count} min={1} max={100} onChange={setCount} />}
              {mode === 'scenes' && <RangeField label={s.sensitivity} hint={s.sensitivityHint} value={sensitivity} min={1} max={100} onChange={setSensitivity} />}
              {mode === 'all' && <p className="field-hint">{s.allHint.replace('{fps}', Math.round(video.fps))}</p>}
              <RangeField label={s.start} value={Number(range.start.toFixed(1))} min={0} max={maxTime} step={0.1} unit=" s" onChange={setStart} />
              <RangeField label={s.end} value={Number(range.end.toFixed(1))} min={0} max={maxTime} step={0.1} unit=" s" onChange={setEnd} />
              <p className="field-hint">
                {planned === null ? s.scenesCount : s.planned.replace('{n}', planned)} · {clock(range.end - range.start)}
              </p>
              {tooMany && (
                <p className="form-status form-status--error" role="alert">
                  {s.tooMany.replace('{max}', MAX_FRAMES)}
                </p>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.output}</legend>
              <div className="field">
                <label htmlFor="vf-format">{t.imageTools.format}</label>
                <select id="vf-format" value={format} onChange={(event) => setFormat(event.target.value)} disabled={busy}>
                  {Object.entries(FORMATS).map(([key, [, ext]]) => (
                    <option key={key} value={key}>
                      {ext.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="vf-size">{s.size}</label>
                <select id="vf-size" value={size} onChange={(event) => setSize(Number(event.target.value))} disabled={busy}>
                  {SIZES.filter((width) => !width || width < video.width).map((width) => (
                    <option key={width} value={width}>
                      {width ? s.sizeWidth.replace('{w}', width) : s.sizeOriginal.replace('{w}', video.width).replace('{h}', video.height)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="field-hint">{s.frameSize.replace('{w}', outWidth).replace('{h}', outHeight)}</p>

              {busy ? (
                <div className="up-progress" role="status">
                  <div className="wc-bar">
                    <span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 2}%` }} />
                  </div>
                  <p className="field-hint">{(progress.stage === 'scan' ? s.scanning : s.extracting).replace('{done}', progress.done).replace('{total}', progress.total)}</p>
                  <button type="button" className="social-btn" onClick={() => abortRef.current?.abort()}>
                    <TbPlayerStop aria-hidden="true" /> {s.stop}
                  </button>
                </div>
              ) : (
                <button type="button" className="contact-btn" onClick={extract} disabled={tooMany}>
                  <TbDownload aria-hidden="true" /> {s.extract}
                </button>
              )}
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
                  clearFrames();
                  handleRef.current?.input.dispose();
                  handleRef.current = null;
                  setVideo(null);
                }}
              >
                {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="mediabunny" how={s.how} faq={s.faq} />
    </section>
  );
}
