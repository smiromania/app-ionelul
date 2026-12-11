import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbMovie, TbVideo, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { formatBytes, saveBlob } from '../../tools/image/codecs';
import { VIDEO_ACCEPT, isCanceled, prepare, probe, supported } from '../../tools/media/convert';
import JobPip from '../../components/tool/JobPip';

const TOOL = tools.find((tool) => tool.id === 'video-compressor');
const HEIGHTS = [0, 1080, 720, 480, 360, 240];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

export default function VideoCompressor() {
  const { locale, t } = useI18n();
  const s = t.videoCompressor;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { file, url, name, size, duration, width, height, hasAudio }
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [settings, setSettings] = useState({ format: 'mp4', height: 720, quality: 'medium', mute: false });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null); // { blob, url, ext }
  const job = useRef(null);
  const videoRef = useRef(null);
  const set = (key) => (value) => {
    setSettings((old) => ({ ...old, [key]: value }));
    setResult(null);
  };

  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);
  useEffect(() => () => job.current?.cancel(), []);

  async function load([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const info = await probe(file);
      if (!info.hasVideo || !(info.duration > 0)) throw new Error('no video');
      setVideo({ file, url: URL.createObjectURL(file), name: file.name, size: file.size, ...info });
      setRange({ start: 0, end: info.duration });
    } catch {
      setError(s.unreadable);
    } finally {
      setLoading(false);
    }
  }

  function setStart(value) {
    setResult(null);
    setRange((old) => ({ start: Math.min(value, old.end - 0.1), end: old.end }));
  }
  function setEnd(value) {
    setResult(null);
    setRange((old) => ({ start: old.start, end: Math.max(value, old.start + 0.1) }));
  }

  async function convert() {
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const height = settings.height && settings.height < video.height ? settings.height : undefined;
      const prepared = await prepare(video.file, {
        kind: settings.format,
        trim: { start: range.start, end: range.end },
        video: { height, quality: settings.quality },
        audio: settings.mute ? { discard: true } : undefined,
        onProgress: (value) => setProgress(value),
      });
      if (!prepared.valid) throw new Error('unsupported');
      job.current = prepared;
      const { blob, ext } = await prepared.run();
      setResult({ blob, ext, url: URL.createObjectURL(blob) });
    } catch (failure) {
      if (!isCanceled(failure)) {
        console.error(failure);
        setError(failure.message === 'unsupported' ? s.unsupported : s.failed);
      }
    } finally {
      job.current = null;
      setProgress(null);
    }
  }

  const clip = video ? Math.max(0, range.end - range.start) : 0;
  const max = video ? Number(video.duration.toFixed(1)) : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <>
          <FileDrop
            onFiles={load}
            accept={VIDEO_ACCEPT}
            title={s.drop}
            hint={s.dropHint}
            formats={s.formats}
            icon={TbVideo}
            busyLabel={loading ? s.reading : undefined}
            error={error ?? (typeof window !== 'undefined' && !supported() ? s.noSupport : undefined)}
          />
          <p className="field-hint">{s.privacy}</p>
        </>
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <video ref={videoRef} src={video.url} controls playsInline className="sr-video" />
            <div className="tool-actions">
              <button type="button" className="social-btn" onClick={() => setStart(videoRef.current.currentTime)}>
                {s.startHere}
              </button>
              <button type="button" className="social-btn" onClick={() => setEnd(videoRef.current.currentTime)}>
                {s.endHere}
              </button>
            </div>
            <small className="field-hint">{s.info.replace('{size}', formatBytes(video.size)).replace('{dims}', `${video.width} × ${video.height}`).replace('{length}', clock(video.duration))}</small>

            {result && (
              <div className="panel-group" aria-live="polite">
                <h2 className="panel-group__title">{s.result}</h2>
                <video src={result.url} controls playsInline className="sr-video" />
                <p className="field-hint">
                  {s.resultSize.replace('{before}', formatBytes(video.size)).replace('{after}', formatBytes(result.blob.size))}
                  {result.blob.size < video.size && ` (−${Math.round((1 - result.blob.size / video.size) * 100)}%)`}
                </p>
                <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${video.name.replace(/\.[^.]+$/, '')}-${s.suffix}.${result.ext}`)}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
              </div>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.trim}</legend>
              <RangeField label={s.start} value={Number(range.start.toFixed(1))} min={0} max={max} step={0.1} unit=" s" onChange={setStart} />
              <RangeField label={s.end} value={Number(range.end.toFixed(1))} min={0} max={max} step={0.1} unit=" s" onChange={setEnd} />
              <p className="field-hint">{s.length.replace('{length}', clock(clip))}</p>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <div className="field">
                <label htmlFor="vc-format">{s.format}</label>
                <select id="vc-format" value={settings.format} onChange={(event) => set('format')(event.target.value)}>
                  <option value="mp4">MP4</option>
                  <option value="webm">WebM</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="vc-height">{s.resolution}</label>
                <select id="vc-height" value={settings.height} onChange={(event) => set('height')(Number(event.target.value))}>
                  {HEIGHTS.filter((h) => h === 0 || h < video.height).map((h) => (
                    <option key={h} value={h}>
                      {h === 0 ? s.original : `${h}p`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="vc-quality">{s.quality}</label>
                <select id="vc-quality" value={settings.quality} onChange={(event) => set('quality')(event.target.value)}>
                  {['high', 'medium', 'low'].map((id) => (
                    <option key={id} value={id}>
                      {s.qualities[id]}
                    </option>
                  ))}
                </select>
              </div>
              {video.hasAudio && (
                <label className="check-field">
                  <input type="checkbox" checked={settings.mute} onChange={(event) => set('mute')(event.target.checked)} />
                  {s.mute}
                </label>
              )}
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={convert} disabled={progress !== null}>
                  <TbMovie aria-hidden="true" /> {progress !== null ? s.working.replace('{percent}', Math.round(progress * 100)) : s.convert}
                </button>
                {progress !== null && (
                  <button type="button" className="social-btn" onClick={() => job.current?.cancel()}>
                    <TbX aria-hidden="true" /> {s.cancel}
                  </button>
                )}
              </div>
              {progress !== null && <progress className="vc-progress" max={1} value={progress} aria-label={s.progressLabel} />}
              {progress !== null && <JobPip value={progress} text={`${s.progressLabel}: ${Math.round(progress * 100)}%`} />}
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setVideo(null);
                  setResult(null);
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
