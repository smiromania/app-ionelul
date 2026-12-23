import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbEye, TbSparkles, TbVideo, TbX } from 'react-icons/tb';
import CompareView from '../../components/tool/CompareView';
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
import { VIDEO_ACCEPT, isCanceled, supported } from '../../tools/media/convert';
import JobPip from '../../components/tool/JobPip';

const ACCEPT = `${VIDEO_ACCEPT},.wmv,.flv,.mpg,.mpeg`;

const TOOL = tools.find((tool) => tool.id === 'video-upscaler');
const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
const minutes = (seconds) => (seconds < 90 ? `${Math.max(1, Math.round(seconds))} s` : `${Math.round(seconds / 60)} min`);
const load = () => import('../../tools/upscale/video');

export default function VideoUpscaler() {
  const { locale, t } = useI18n();
  const s = t.videoUpscaler;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { file, url, name, size, duration, width, height, fps, hasAudio, converted, lostSound }
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [settings, setSettings] = useState({ model: 'general', scale: 2 });
  const [sizes, setSizes] = useState({}); // scale -> output size, or null when too large
  const [backend, setBackend] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(null); // null, or { stage: 'read' | 'download' | 'convert', share }
  useJobActivity(loading !== null && loading.stage !== 'read');
  const [busy, setBusy] = useState(null); // { stage: 'download' | 'preview' | 'frames', share, frame?, total? }
  const [preview, setPreview] = useState(null); // { before, after, seconds }
  const [result, setResult] = useState(null); // { blob, url, ext }
  const job = useRef(null);
  const upscaler = useRef(null); // { model, instance }
  const videoRef = useRef(null);

  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);
  useEffect(() => () => preview && (URL.revokeObjectURL(preview.before), URL.revokeObjectURL(preview.after)), [preview]);
  useEffect(
    () => () => {
      job.current?.cancel();
      upscaler.current?.instance.terminate();
    },
    [],
  );

  function set(key, value) {
    setSettings((old) => ({ ...old, [key]: value }));
    setResult(null);
    setPreview(null);
  }

  async function open([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    setPreview(null);
    setLoading({ stage: 'read', share: 0 });
    try {
      const { probeVideo, outputSize } = await load();
      let info = await probeVideo(file).catch(() => ({ decodable: false, hasAudio: false }));
      let source = file;
      // Codecs the browser can't decode go through ffmpeg.wasm first, every frame kept.
      if (info && !info.decodable) {
        const { transcode } = await import('../../tools/behaviour/transcode');
        source = await transcode(file, { onProgress: (stage, share) => setLoading({ stage, share }) });
        info = { ...(await probeVideo(source)), converted: true, lostSound: info.hasAudio };
      }
      if (!info?.decodable || !(info.duration > 0)) throw new Error('no video');
      const fit = { 2: outputSize(info.width, info.height, 2), 4: outputSize(info.width, info.height, 4) };
      setSizes(fit);
      setVideo({ file: source, url: URL.createObjectURL(source), name: file.name, size: file.size, ...info });
      // Short clips by default: every frame goes through the model.
      setRange({ start: 0, end: Math.min(info.duration, 5) });
      setSettings((old) => ({ ...old, scale: fit[old.scale] ? old.scale : 2 }));
      if (!fit[2]) setError(s.tooLarge);
    } catch {
      setError(s.unreadable);
    } finally {
      setLoading(null);
    }
  }

  /** The worker for the chosen model, loaded once. */
  async function getUpscaler() {
    if (upscaler.current?.model !== settings.model) {
      upscaler.current?.instance.terminate();
      const { createFrameUpscaler } = await load();
      const instance = createFrameUpscaler(settings.model, { onDownload: (share) => setBusy({ stage: 'download', share }) });
      upscaler.current = { model: settings.model, instance };
    }
    try {
      setBackend(await upscaler.current.instance.ready);
    } catch (failure) {
      upscaler.current = null;
      throw failure;
    }
    return upscaler.current.instance;
  }

  async function previewFrame() {
    setError(null);
    setBusy({ stage: 'download', share: 0 });
    try {
      const instance = await getUpscaler();
      setBusy({ stage: 'preview', share: 0 });
      const { frameRenderer } = await load();
      const el = videoRef.current;
      el.pause();
      const renderer = frameRenderer(instance, video.width, video.height, settings.scale);
      const started = performance.now();
      const canvas = await renderer.render((ctx) => ctx.drawImage(el, 0, 0, video.width, video.height));
      const seconds = (performance.now() - started) / 1000;
      const before = new OffscreenCanvas(renderer.width, renderer.height).getContext('2d');
      // The plain enlargement a player would show, to compare against.
      before.imageSmoothingQuality = 'high';
      before.drawImage(el, 0, 0, renderer.width, renderer.height);
      const [b, a] = await Promise.all([before.canvas.convertToBlob(), canvas.convertToBlob()]);
      setPreview({ before: URL.createObjectURL(b), after: URL.createObjectURL(a), seconds });
    } catch (failure) {
      console.error(failure);
      setError(s.failed);
    } finally {
      setBusy(null);
    }
  }

  async function upscale() {
    setError(null);
    setResult(null);
    setBusy({ stage: 'download', share: 0 });
    const total = Math.max(1, Math.round((range.end - range.start) * video.fps));
    try {
      const instance = await getUpscaler();
      setBusy({ stage: 'frames', share: 0, frame: 0, total });
      const { prepareUpscale } = await load();
      const prepared = await prepareUpscale(video.file, video, {
        upscaler: instance,
        scale: settings.scale,
        trim: { start: range.start, end: range.end },
        onProgress: (share) => setBusy((old) => old && { ...old, share }),
        onFrame: (frame) => setBusy((old) => old && { ...old, frame }),
      });
      job.current = prepared;
      const { blob, ext } = await prepared.run();
      setResult({ blob, ext, url: URL.createObjectURL(blob) });
    } catch (failure) {
      if (!isCanceled(failure)) {
        console.error(failure);
        setError(failure.code === 'unsupported' ? s.unsupported : s.failed);
      }
    } finally {
      job.current = null;
      setBusy(null);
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

  const clip = video ? Math.max(0, range.end - range.start) : 0;
  const frames = video ? Math.round(clip * video.fps) : 0;
  const max = video ? Number(video.duration.toFixed(1)) : 0;
  const size = video && sizes[settings.scale];
  const status = busy
    ? busy.stage === 'download'
      ? s.downloading.replace('{percent}', Math.round(busy.share * 100))
      : busy.stage === 'preview'
        ? s.previewing
        : s.working.replace('{frame}', busy.frame).replace('{total}', busy.total)
    : null;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <>
          <FileDrop
            onFiles={open}
            accept={ACCEPT}
            title={s.drop}
            hint={s.dropHint}
            formats={s.formats}
            icon={TbVideo}
            busyLabel={loading ? (loading.stage === 'read' ? s.reading : (loading.stage === 'download' ? s.downloadingConverter : s.converting).replace('{percent}', Math.round(loading.share * 100))) : undefined}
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
              <button type="button" className="social-btn" onClick={previewFrame} disabled={busy !== null || !size}>
                <TbEye aria-hidden="true" /> {s.preview}
              </button>
            </div>
            <small className="field-hint">
              {s.info.replace('{size}', formatBytes(video.size)).replace('{dims}', `${video.width} × ${video.height}`).replace('{length}', clock(video.duration)).replace('{fps}', Math.round(video.fps))}
            </small>

            {video.converted && (
              <p className="field-hint">
                {s.convertedNote}
                {video.lostSound && ` ${s.convertedNoSound}`}
              </p>
            )}

            {preview && (
              <div className="panel-group" aria-live="polite">
                <h2 className="panel-group__title">{s.previewTitle}</h2>
                <CompareView before={preview.before} after={preview.after} beforeLabel={s.before} afterLabel={s.after} label={s.compare} />
                <p className="field-hint">{s.estimate.replace('{seconds}', preview.seconds.toFixed(1)).replace('{total}', minutes(preview.seconds * frames))}</p>
              </div>
            )}

            {result && (
              <div className="panel-group" aria-live="polite">
                <h2 className="panel-group__title">{s.result}</h2>
                <video src={result.url} controls playsInline className="sr-video" />
                <p className="field-hint">{s.resultSize.replace('{dims}', `${size.width} × ${size.height}`).replace('{size}', formatBytes(result.blob.size))}</p>
                <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${video.name.replace(/\.[^.]+$/, '')}-${settings.scale}x.${result.ext}`)}>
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
              <p className="field-hint">{s.length.replace('{length}', clock(clip)).replace('{frames}', frames)}</p>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <div className="field">
                <label htmlFor="vu-model">{s.model}</label>
                <select id="vu-model" value={settings.model} onChange={(event) => set('model', event.target.value)}>
                  <option value="general">{s.models.general}</option>
                  <option value="anime">{s.models.anime}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="vu-scale">{s.scale}</label>
                <select id="vu-scale" value={settings.scale} onChange={(event) => set('scale', Number(event.target.value))}>
                  {[2, 4].map((k) => (
                    <option key={k} value={k} disabled={!sizes[k]}>
                      {sizes[k] ? `${k}× (${sizes[k].width} × ${sizes[k].height})` : `${k}× – ${s.tooLargeShort}`}
                    </option>
                  ))}
                </select>
              </div>
              {backend && <p className="field-hint">{backend === 'webgpu' ? s.gpu : s.cpu}</p>}
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={upscale} disabled={busy !== null || !size}>
                  <TbSparkles aria-hidden="true" /> {status ?? s.upscale}
                </button>
                {busy?.stage === 'frames' && (
                  <button type="button" className="social-btn" onClick={() => job.current?.cancel()}>
                    <TbX aria-hidden="true" /> {s.cancel}
                  </button>
                )}
              </div>
              {busy && <progress className="vc-progress" max={1} value={busy.stage === 'frames' ? busy.frame / busy.total : busy.share} aria-label={s.progressLabel} />}
              {busy && <JobPip value={busy.stage === 'frames' ? busy.frame / busy.total : busy.share} text={busy.stage === 'frames' ? `${busy.frame} / ${busy.total}` : ''} />}
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  job.current?.cancel();
                  setVideo(null);
                  setResult(null);
                  setPreview(null);
                  setError(null);
                }}
              >
                {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="videoUpscaler" how={s.how} faq={s.faq} />
    </section>
  );
}
