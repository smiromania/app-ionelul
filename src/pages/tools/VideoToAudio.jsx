import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbMusic, TbVideo, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { formatBytes, saveBlob } from '../../tools/image/codecs';
import { MEDIA_ACCEPT, audioSupport, isCanceled, prepare, probe, supported } from '../../tools/media/convert';
import JobPip from '../../components/tool/JobPip';

const TOOL = tools.find((tool) => tool.id === 'video-to-audio');
const FORMATS = ['mp3', 'm4a', 'ogg', 'wav'];
const BITRATES = [64, 96, 128, 192, 256, 320];
const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

export default function VideoToAudio() {
  const { locale, t } = useI18n();
  const s = t.videoToAudio;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [media, setMedia] = useState(null); // { file, name, size, duration, hasVideo }
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [settings, setSettings] = useState({ format: 'mp3', bitrate: 192, mono: false });
  const [formats, setFormats] = useState({ mp3: true, wav: true, m4a: true, ogg: true });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null); // { blob, url, ext }
  const job = useRef(null);
  const set = (key) => (value) => {
    setSettings((old) => ({ ...old, [key]: value }));
    setResult(null);
  };

  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);
  useEffect(() => () => job.current?.cancel(), []);
  useEffect(() => {
    if (supported()) audioSupport().then(setFormats, () => {});
  }, []);

  async function load([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const info = await probe(file);
      if (!info.hasAudio || !(info.duration > 0)) throw new Error('no audio');
      setMedia({ file, name: file.name, size: file.size, ...info });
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
      const lossy = settings.format !== 'wav';
      const prepared = await prepare(media.file, {
        kind: settings.format,
        trim: { start: range.start, end: range.end },
        video: { discard: true },
        audio: { ...(lossy ? { bitrate: settings.bitrate * 1000 } : {}), ...(settings.mono ? { numberOfChannels: 1 } : {}) },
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

  const clip = media ? Math.max(0, range.end - range.start) : 0;
  const max = media ? Number(media.duration.toFixed(1)) : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!media ? (
        <>
          <FileDrop
            onFiles={load}
            accept={MEDIA_ACCEPT}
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
            <p className="field-hint">{s.info.replace('{name}', media.name).replace('{size}', formatBytes(media.size)).replace('{length}', clock(media.duration))}</p>
            {result && (
              <div className="panel-group" aria-live="polite">
                <h2 className="panel-group__title">{s.result}</h2>
                <audio src={result.url} controls className="vc-audio" />
                <p className="field-hint">{formatBytes(result.blob.size)}</p>
                <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${media.name.replace(/\.[^.]+$/, '')}.${result.ext}`)}>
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
                <label htmlFor="va-format">{s.format}</label>
                <select id="va-format" value={settings.format} onChange={(event) => set('format')(event.target.value)}>
                  {FORMATS.map((id) => (
                    <option key={id} value={id} disabled={!formats[id]}>
                      {s.formatNames[id]}
                    </option>
                  ))}
                </select>
              </div>
              {settings.format !== 'wav' && (
                <div className="field">
                  <label htmlFor="va-bitrate">{s.bitrate}</label>
                  <select id="va-bitrate" value={settings.bitrate} onChange={(event) => set('bitrate')(Number(event.target.value))}>
                    {BITRATES.map((kbps) => (
                      <option key={kbps} value={kbps}>
                        {kbps} kbps
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="check-field">
                <input type="checkbox" checked={settings.mono} onChange={(event) => set('mono')(event.target.checked)} />
                {s.mono}
              </label>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={convert} disabled={progress !== null}>
                  <TbMusic aria-hidden="true" /> {progress !== null ? s.working.replace('{percent}', Math.round(progress * 100)) : s.convert}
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
                  setMedia(null);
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
