import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbMovie, TbVideo } from 'react-icons/tb';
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
import { encodeGif, makeFrame } from '../../tools/image/gif';

const TOOL = tools.find((tool) => tool.id === 'video-to-gif');

const ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.3gp';
const MAX_SECONDS = 30;
const MAX_FRAMES = 300;

const seekTo = (video, time) =>
  new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', fail);
      resolve();
    };
    const fail = () => {
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', fail);
      reject(new Error('Seek failed'));
    };
    video.addEventListener('seeked', done);
    video.addEventListener('error', fail);
    video.currentTime = time;
  });

const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

export default function VideoToGif() {
  const { locale, t } = useI18n();
  const s = t.videoToGif;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { url, name, duration, width, height }
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [settings, setSettings] = useState({ fps: 10, width: 480 });
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState(null); // { stage: 'frames' | 'encode', done, total }
  useJobActivity(progress !== null);
  const [result, setResult] = useState(null); // { blob, url }
  const videoRef = useRef(null);

  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  function load([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    const ready = () => {
      if (!Number.isFinite(probe.duration) || !probe.videoWidth) {
        URL.revokeObjectURL(url);
        setError(s.unreadable);
        return;
      }
      setVideo({ url, name: file.name, duration: probe.duration, width: probe.videoWidth, height: probe.videoHeight });
      setRange({ start: 0, end: Math.min(probe.duration, 5) });
    };
    probe.onloadedmetadata = () => {
      if (probe.duration === Infinity) {
        // Browser-recorded WebM has no length in its header; seeking far past the end makes the browser work it out.
        probe.ontimeupdate = () => {
          probe.ontimeupdate = null;
          ready();
        };
        probe.currentTime = 1e101;
      } else {
        ready();
      }
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      setError(s.unreadable);
    };
    probe.src = url;
  }

  const clip = Math.max(0, range.end - range.start);
  const width = video ? Math.min(settings.width, video.width) : settings.width;
  const frameCount = Math.min(MAX_FRAMES, Math.max(1, Math.round(clip * settings.fps)));
  const tooLong = clip > MAX_SECONDS;

  function setStart(value) {
    setResult(null);
    setRange((current) => ({ start: Math.min(value, current.end - 0.1), end: current.end }));
  }
  function setEnd(value) {
    setResult(null);
    setRange((current) => ({ start: current.start, end: Math.max(value, current.start + 0.1) }));
  }

  async function create() {
    setError(null);
    setResult(null);
    const element = document.createElement('video');
    element.muted = true;
    element.playsInline = true;
    element.src = video.url;
    try {
      await new Promise((resolve, reject) => {
        element.onloadeddata = resolve;
        element.onerror = reject;
      });
      const height = Math.max(1, Math.round((video.height / video.width) * width));
      const frames = [];
      for (let i = 0; i < frameCount; i++) {
        setProgress({ stage: 'frames', done: i, total: frameCount });
        // Stay a hair inside the clip: seeking to the very end can return nothing.
        await seekTo(element, Math.min(range.start + i / settings.fps, video.duration - 0.05));
        frames.push(makeFrame(element, width, height, 'cover', '#000000'));
      }
      const blob = await encodeGif(frames, {
        delay: Math.round(1000 / settings.fps),
        loop: true,
        onProgress: (done) => setProgress({ stage: 'encode', done, total: frameCount }),
      });
      setResult({ blob, url: URL.createObjectURL(blob) });
    } catch (convertError) {
      console.error(convertError);
      setError(s.error);
    } finally {
      element.removeAttribute('src');
      element.load();
      setProgress(null);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <FileDrop
          onFiles={load}
          accept={ACCEPT}
          title={s.drop}
          hint={s.dropHint}
          formats={s.formats}
          icon={TbVideo}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <video ref={videoRef} src={video.url} controls playsInline muted className="sr-video" />
            <div className="tool-actions">
              <button type="button" className="social-btn" onClick={() => setStart(videoRef.current.currentTime)}>
                {s.startHere}
              </button>
              <button type="button" className="social-btn" onClick={() => setEnd(videoRef.current.currentTime)}>
                {s.endHere}
              </button>
            </div>
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.clip}</legend>
              <RangeField label={s.start} value={Number(range.start.toFixed(1))} min={0} max={Number(video.duration.toFixed(1))} step={0.1} unit=" s" onChange={setStart} />
              <RangeField label={s.end} value={Number(range.end.toFixed(1))} min={0} max={Number(video.duration.toFixed(1))} step={0.1} unit=" s" onChange={setEnd} />
              <p className="field-hint">{s.length.replace('{length}', clock(clip))}</p>
              {tooLong && (
                <p className="form-status form-status--error" role="alert">
                  {s.tooLong.replace('{max}', MAX_SECONDS)}
                </p>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <RangeField
                label={s.fps}
                value={settings.fps}
                min={2}
                max={20}
                unit=" fps"
                onChange={(fps) => {
                  setSettings((current) => ({ ...current, fps }));
                  setResult(null);
                }}
              />
              <RangeField
                label={s.width}
                value={settings.width}
                min={120}
                max={720}
                step={20}
                unit=" px"
                onChange={(next) => {
                  setSettings((current) => ({ ...current, width: next }));
                  setResult(null);
                }}
              />
              <p className="field-hint">{s.estimate.replace('{frames}', frameCount).replace('{size}', `${width} × ${Math.round((video.height / video.width) * width)}`)}</p>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={create} disabled={progress !== null || tooLong}>
                  <TbMovie aria-hidden="true" />{' '}
                  {progress ? (progress.stage === 'frames' ? s.reading : s.encoding).replace('{done}', progress.done).replace('{total}', progress.total) : s.create}
                </button>
              </div>
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              {result && (
                <>
                  <img src={result.url} alt={s.resultAlt} className="gif-result" />
                  <p className="field-hint">{formatBytes(result.blob.size)}</p>
                  <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${video.name.replace(/\.[^.]+$/, '')}.gif`)}>
                    <TbDownload aria-hidden="true" /> {s.download}
                  </button>
                </>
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

      <ToolFooter tool={TOOL} credits="gifenc" how={s.how} faq={s.faq} />
    </section>
  );
}
