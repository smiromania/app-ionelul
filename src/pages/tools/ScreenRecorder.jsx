import { useCallback, useState } from 'react';
import { TbDeviceDesktop, TbDownload, TbPlayerPause, TbPlayerPlay, TbPlayerStopFilled, TbRefresh } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import useRecorder, { clockText, extensionFor } from '../../tools/record/useRecorder';

const TOOL = tools.find((tool) => tool.id === 'screen-recorder');
const MIMES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const QUALITY = { high: 8_000_000, medium: 4_000_000, low: 1_500_000 };

export default function ScreenRecorder() {
  const { locale, t } = useI18n();
  const s = t.screenRecorder;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [options, setOptions] = useState({ fps: 30, quality: 'medium', system: true, mic: false });

  const getStream = useCallback(async () => {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: options.fps }, audio: options.system });
    let mic = null;
    if (options.mic) {
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        // No microphone: record the screen without it rather than failing.
      }
    }
    const sources = [screen, mic].filter((stream) => stream?.getAudioTracks().length);
    if (sources.length < 2) {
      return { stream: screen, cleanup: () => mic?.getTracks().forEach((track) => track.stop()) };
    }
    // MediaRecorder takes one audio track, so system sound and microphone are mixed into one.
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const destination = context.createMediaStreamDestination();
    for (const source of sources) context.createMediaStreamSource(source).connect(destination);
    const stream = new MediaStream([...screen.getVideoTracks(), ...destination.stream.getAudioTracks()]);
    return {
      stream,
      cleanup: () => {
        screen.getTracks().forEach((track) => track.stop());
        mic.getTracks().forEach((track) => track.stop());
        context.close();
      },
    };
  }, [options]);

  const rec = useRecorder({ getStream, mimes: MIMES, videoBitsPerSecond: QUALITY[options.quality] });
  const supported = typeof window === 'undefined' || (Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof MediaRecorder !== 'undefined');
  const recording = rec.state === 'recording' || rec.state === 'paused';
  const set = (key) => (value) => setOptions((current) => ({ ...current, [key]: value }));

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="vr-card">
        <div className="vr-clock" role="timer" aria-live="off">
          {clockText(rec.seconds)}
        </div>
        {rec.state === 'paused' && <p className="field-hint">{s.paused}</p>}

        <div className="tool-actions">
          {!recording && (
            <button type="button" className="contact-btn" onClick={rec.start} disabled={!supported}>
              <TbDeviceDesktop aria-hidden="true" /> {rec.result ? s.again : s.start}
            </button>
          )}
          {recording && (
            <>
              <button type="button" className="contact-btn" onClick={rec.stop}>
                <TbPlayerStopFilled aria-hidden="true" /> {s.stop}
              </button>
              {rec.state === 'recording' ? (
                <button type="button" className="social-btn" onClick={rec.pause}>
                  <TbPlayerPause aria-hidden="true" /> {s.pause}
                </button>
              ) : (
                <button type="button" className="social-btn" onClick={rec.resume}>
                  <TbPlayerPlay aria-hidden="true" /> {s.resume}
                </button>
              )}
            </>
          )}
          {rec.result && !recording && (
            <button type="button" className="text-btn" onClick={rec.reset}>
              <TbRefresh aria-hidden="true" /> {s.discard}
            </button>
          )}
        </div>

        {!recording && !rec.result && (
          <fieldset className="panel-group">
            <legend>{s.options}</legend>
            <div className="field-row field-row--tight">
              <div className="field">
                <label htmlFor="sr-fps">{s.fps}</label>
                <select id="sr-fps" value={options.fps} onChange={(e) => set('fps')(Number(e.target.value))}>
                  {[15, 30, 60].map((fps) => (
                    <option key={fps} value={fps}>
                      {fps} fps
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sr-quality">{s.quality}</label>
                <select id="sr-quality" value={options.quality} onChange={(e) => set('quality')(e.target.value)}>
                  {Object.keys(QUALITY).map((key) => (
                    <option key={key} value={key}>
                      {s.qualities[key]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={options.system} onChange={(e) => set('system')(e.target.checked)} />
              {s.system}
            </label>
            <label className="check-field">
              <input type="checkbox" checked={options.mic} onChange={(e) => set('mic')(e.target.checked)} />
              {s.mic}
            </label>
            <p className="field-hint">{s.systemHint}</p>
          </fieldset>
        )}

        {!supported && (
          <p className="form-status form-status--error" role="alert">
            {s.unsupported}
          </p>
        )}
        {rec.error && (
          <p className="form-status form-status--error" role="alert">
            {s.errors[rec.error]}
          </p>
        )}

        {rec.result && !recording && (
          <div className="vr-result">
            <video controls src={rec.result.url} className="sr-video" playsInline />
            <div className="tool-actions">
              <button
                type="button"
                className="contact-btn"
                onClick={() => saveBlob(rec.result.blob, `screen-recording.${extensionFor(rec.result.mime)}`)}
              >
                <TbDownload aria-hidden="true" /> {s.download.replace('{format}', extensionFor(rec.result.mime).toUpperCase())}
              </button>
            </div>
          </div>
        )}
        <p className="field-hint">{s.privacy}</p>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
