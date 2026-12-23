import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TbDownload, TbTransform, TbVideo, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { formatBytes, saveBlob } from '../../tools/image/codecs';
import { ACCEPT, AUDIO_LABELS, CONTAINERS, VIDEO_LABELS, canCopy, isCanceled, prepare, probe, supported } from '../../tools/media/videoConvert';
import JobPip from '../../components/tool/JobPip';

const TOOL = tools.find((tool) => tool.id === 'video-converter');
const HEIGHTS = [0, 2160, 1440, 1080, 720, 480, 360, 240, 180];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** Keeps a choice the container allows: the original stream when it fits, else its first codec. */
function fitChoice(choice, container, kind, source) {
  const list = CONTAINERS[container][kind];
  if (!source) return kind === 'audio' ? 'none' : choice;
  if (choice === 'none' || list.includes(choice) || (choice === 'copy' && canCopy(container, source))) return choice;
  return canCopy(container, source) ? 'copy' : list[0];
}

export default function VideoConverter() {
  const { locale, t, to } = useI18n();
  const s = t.videoConverter;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { file, url, name, size, playable, ...probe }
  const [settings, setSettings] = useState({ container: 'mp4', video: 'copy', audio: 'copy', height: 0, quality: 'medium' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(null); // null, or the download share while reading needs ffmpeg
  useJobActivity(loading !== null);
  const [progress, setProgress] = useState(null); // { stage: 'download' | 'convert', share }
  const [result, setResult] = useState(null); // { blob, url, ext, playable }
  const job = useRef(null);

  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);
  useEffect(() => () => job.current?.cancel(), []);

  function choose(next) {
    setResult(null);
    setSettings((old) => {
      const merged = { ...old, ...next };
      return {
        ...merged,
        video: fitChoice(merged.video, merged.container, 'video', video?.videoCodec),
        audio: fitChoice(merged.audio, merged.container, 'audio', video?.audioCodec),
      };
    });
  }

  async function load([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    setLoading(0);
    try {
      const info = await probe(file, { onProgress: (stage, share) => stage === 'download' && setLoading(share) });
      setVideo({ file, url: URL.createObjectURL(file), name: file.name, size: file.size, playable: true, ...info });
      const container = info.videoCodec ? 'mp4' : 'mkv';
      setSettings((old) => ({
        ...old,
        container,
        video: fitChoice('copy', container, 'video', info.videoCodec),
        audio: fitChoice('copy', container, 'audio', info.audioCodec),
      }));
    } catch (failure) {
      console.error(failure);
      setError(s.unreadable);
    } finally {
      setLoading(null);
    }
  }

  async function convert() {
    setError(null);
    setResult(null);
    setProgress({ stage: 'convert', share: 0 });
    try {
      const prepared = await prepare(video.file, video, {
        ...settings,
        height: settings.height || undefined,
        onProgress: (stage, share) => setProgress({ stage, share }),
      });
      job.current = prepared;
      const { blob, ext } = await prepared.run();
      setResult({ blob, ext, url: URL.createObjectURL(blob), playable: true });
    } catch (failure) {
      if (!isCanceled(failure)) {
        console.error(failure);
        setError(failure.code === 'unsupported' ? s.unsupported : video.videoCodec === 'vvc' ? s.vvc : s.failed);
      }
    } finally {
      job.current = null;
      setProgress(null);
    }
  }

  const reencodes = video && (settings.video !== 'copy' || (settings.audio !== 'copy' && settings.audio !== 'none'));
  const usesFfmpeg = video && (video.engine === 'ffmpeg' || CONTAINERS[settings.container].ffmpegOnly);
  const codecName = (codec, labels) => labels[codec] ?? (codec === 'unknown' ? s.unknownCodec : codec?.toUpperCase());
  const base = video?.name.replace(/\.[^.]+$/, '');
  const sameExt = video && video.name.toLowerCase().endsWith(`.${settings.container}`);
  const percent = progress ? Math.round(progress.share * 100) : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <>
          <FileDrop
            onFiles={load}
            accept={ACCEPT}
            title={s.drop}
            hint={s.dropHint}
            formats={s.formats}
            icon={TbVideo}
            busyLabel={loading === null ? undefined : loading > 0 ? s.downloading.replace('{percent}', Math.round(loading * 100)) : s.reading}
            error={error ?? (typeof window !== 'undefined' && !supported() ? s.noSupport : undefined)}
          />
          <p className="field-hint">{s.privacy}</p>
        </>
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {video.playable ? (
              <video src={video.url} controls playsInline className="sr-video" onError={() => setVideo((old) => ({ ...old, playable: false }))} />
            ) : (
              <p className="field-hint">{s.noPreview}</p>
            )}
            <dl className="vconv-info" aria-label={s.input}>
              <div className="meta-row">
                <dt>{s.container}</dt>
                <dd>{video.container ?? '–'}</dd>
              </div>
              <div className="meta-row">
                <dt>{s.videoCodec}</dt>
                <dd>{video.videoCodec ? codecName(video.videoCodec, VIDEO_LABELS) : s.noVideo}</dd>
              </div>
              <div className="meta-row">
                <dt>{s.audioCodec}</dt>
                <dd>{video.audioCodec ? codecName(video.audioCodec, AUDIO_LABELS) : s.noAudio}</dd>
              </div>
              <div className="meta-row">
                <dt>{s.details}</dt>
                <dd>{[formatBytes(video.size), video.width ? `${video.width} × ${video.height}` : null, video.duration ? clock(video.duration) : null].filter(Boolean).join(' · ')}</dd>
              </div>
            </dl>
            {video.videoCodec === 'vvc' && (
              <p className="form-status form-status--error" role="note">
                {s.vvc}{' '}
                <Link to={to('/mcp')}>{s.vvcLink}</Link>
              </p>
            )}

            {result && (
              <div className="panel-group" aria-live="polite">
                <h2 className="panel-group__title">{s.result}</h2>
                {result.playable ? (
                  <video src={result.url} controls playsInline className="sr-video" onError={() => setResult((old) => ({ ...old, playable: false }))} />
                ) : (
                  <p className="field-hint">{s.noPreview}</p>
                )}
                <p className="field-hint">{s.resultSize.replace('{before}', formatBytes(video.size)).replace('{after}', formatBytes(result.blob.size))}</p>
                <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${base}${sameExt ? `-${s.suffix}` : ''}.${result.ext}`)}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
              </div>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <div className="field">
                <label htmlFor="vconv-container">{s.format}</label>
                <select id="vconv-container" value={settings.container} onChange={(event) => choose({ container: event.target.value })}>
                  {Object.entries(CONTAINERS).map(([id, item]) => (
                    <option key={id} value={id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              {video.videoCodec && (
                <div className="field">
                  <label htmlFor="vconv-video">{s.videoCodec}</label>
                  <select id="vconv-video" value={settings.video} onChange={(event) => choose({ video: event.target.value })}>
                    {canCopy(settings.container, video.videoCodec) && <option value="copy">{s.keep.replace('{codec}', codecName(video.videoCodec, VIDEO_LABELS))}</option>}
                    {CONTAINERS[settings.container].video.map((id) => (
                      <option key={id} value={id}>
                        {VIDEO_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {video.audioCodec && (
                <div className="field">
                  <label htmlFor="vconv-audio">{s.audioCodec}</label>
                  <select id="vconv-audio" value={settings.audio} onChange={(event) => choose({ audio: event.target.value })}>
                    {canCopy(settings.container, video.audioCodec) && <option value="copy">{s.keep.replace('{codec}', codecName(video.audioCodec, AUDIO_LABELS))}</option>}
                    {CONTAINERS[settings.container].audio.map((id) => (
                      <option key={id} value={id}>
                        {AUDIO_LABELS[id]}
                      </option>
                    ))}
                    <option value="none">{s.noSound}</option>
                  </select>
                </div>
              )}
              {settings.video !== 'copy' && video.height > 0 && (
                <div className="field">
                  <label htmlFor="vconv-height">{s.resolution}</label>
                  <select id="vconv-height" value={settings.height} onChange={(event) => choose({ height: Number(event.target.value) })}>
                    {HEIGHTS.filter((h) => h === 0 || h < video.height).map((h) => (
                      <option key={h} value={h}>
                        {h === 0 ? s.original : `${h}p`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {reencodes && (
                <div className="field">
                  <label htmlFor="vconv-quality">{s.quality}</label>
                  <select id="vconv-quality" value={settings.quality} onChange={(event) => choose({ quality: event.target.value })}>
                    {['high', 'medium', 'low'].map((id) => (
                      <option key={id} value={id}>
                        {s.qualities[id]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <p className="field-hint">{reencodes ? s.reencodeHint : s.copyHint}</p>
              {usesFfmpeg && <p className="field-hint">{s.ffmpegHint}</p>}
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={convert} disabled={progress !== null}>
                  <TbTransform aria-hidden="true" />{' '}
                  {progress === null ? s.convert : (progress.stage === 'download' ? s.downloading : s.working).replace('{percent}', percent)}
                </button>
                {progress !== null && (
                  <button type="button" className="social-btn" onClick={() => job.current?.cancel()}>
                    <TbX aria-hidden="true" /> {s.cancel}
                  </button>
                )}
              </div>
              {progress !== null && <progress className="vc-progress" max={1} value={progress.share} aria-label={s.progressLabel} />}
              {progress !== null && <JobPip value={progress.share} text={`${s.progressLabel}: ${percent}%`} />}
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

      <ToolFooter tool={TOOL} credits="videoConverter" how={s.how} faq={s.faq} />
    </section>
  );
}
