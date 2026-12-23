import { useCallback, useEffect, useRef, useState } from 'react';
import { TbDownload, TbLoader2, TbMicrophone, TbPlayerPause, TbPlayerPlay, TbPlayerStopFilled, TbRefresh, TbWaveSine } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import useRecorder, { clockText, extensionFor } from '../../tools/record/useRecorder';
import { toWav } from '../../tools/record/wav';

const TOOL = tools.find((tool) => tool.id === 'voice-recorder');
const MIMES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];

/** Live input level: a bar that follows the microphone. */
function Meter({ stream }) {
  const bar = useRef(null);
  useEffect(() => {
    if (!stream) return undefined;
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame;
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v - 128));
      if (bar.current) bar.current.style.width = `${Math.min(100, (peak / 128) * 140)}%`;
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      context.close();
    };
  }, [stream]);
  return (
    <div className="vr-meter" aria-hidden="true">
      <span ref={bar} />
    </div>
  );
}

export default function VoiceRecorder() {
  const { locale, t } = useI18n();
  const s = t.voiceRecorder;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [options, setOptions] = useState({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState(false);
  const [clean, setClean] = useState(null); // { blob, url, of } of the recording with the noise removed
  const [cleaning, setCleaning] = useState(false);
  useJobActivity(converting || cleaning);

  const getStream = useCallback(async () => ({ stream: await navigator.mediaDevices.getUserMedia({ audio: options }) }), [options]);
  const rec = useRecorder({ getStream, mimes: MIMES });
  const supported = typeof window === 'undefined' || (Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined');
  const recording = rec.state === 'recording' || rec.state === 'paused';

  useEffect(() => () => clean && URL.revokeObjectURL(clean.url), [clean]);

  async function removeNoise() {
    setCleaning(true);
    setConvertError(false);
    try {
      const { decodeToMono, denoise, monoWav } = await import('../../tools/denoise/denoise');
      const { samples, rate } = await decodeToMono(rec.result.blob);
      const blob = monoWav(await denoise(samples, rate), rate);
      setClean({ blob, url: URL.createObjectURL(blob), of: rec.result.url });
    } catch (error) {
      console.error(error);
      setConvertError(true);
    } finally {
      setCleaning(false);
    }
  }

  async function downloadWav() {
    setConverting(true);
    setConvertError(false);
    try {
      saveBlob(await toWav(rec.result.blob), 'recording.wav');
    } catch (error) {
      console.error(error);
      setConvertError(true);
    } finally {
      setConverting(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="vr-card">
        <div className="vr-clock" role="timer" aria-live="off">
          {clockText(rec.seconds)}
        </div>
        {recording && <Meter stream={rec.stream} />}
        {rec.state === 'paused' && <p className="field-hint">{s.paused}</p>}

        <div className="tool-actions">
          {!recording && (
            <button type="button" className="contact-btn" onClick={rec.start} disabled={!supported}>
              <TbMicrophone aria-hidden="true" /> {rec.result ? s.again : s.start}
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
            {['echoCancellation', 'noiseSuppression', 'autoGainControl'].map((key) => (
              <label key={key} className="check-field">
                <input type="checkbox" checked={options[key]} onChange={(e) => setOptions((current) => ({ ...current, [key]: e.target.checked }))} />
                {s.filters[key]}
              </label>
            ))}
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
            <audio controls src={rec.result.url} className="vr-audio" />
            <div className="tool-actions">
              <button
                type="button"
                className="contact-btn"
                onClick={() => saveBlob(rec.result.blob, `recording.${extensionFor(rec.result.mime)}`)}
              >
                <TbDownload aria-hidden="true" /> {s.download.replace('{format}', extensionFor(rec.result.mime).toUpperCase())}
              </button>
              <button type="button" className="social-btn" onClick={downloadWav} disabled={converting}>
                <TbDownload aria-hidden="true" /> {converting ? s.converting : s.downloadWav}
              </button>
            </div>
            <div className="vr-clean">
              <button type="button" className="social-btn" onClick={removeNoise} disabled={cleaning || clean?.of === rec.result.url}>
                {cleaning ? <TbLoader2 className="spin" aria-hidden="true" /> : <TbWaveSine aria-hidden="true" />} {cleaning ? s.cleaning : s.removeNoise}
              </button>
              <small className="field-hint">{s.removeNoiseHint}</small>
              {clean?.of === rec.result.url && (
                <>
                  <span className="field-label">{s.cleaned}</span>
                  <audio controls src={clean.url} className="vr-audio" />
                  <button type="button" className="contact-btn" onClick={() => saveBlob(clean.blob, 'recording-clean.wav')}>
                    <TbDownload aria-hidden="true" /> {s.downloadClean}
                  </button>
                </>
              )}
            </div>
            {convertError && (
              <p className="form-status form-status--error" role="alert">
                {s.errors.convert}
              </p>
            )}
          </div>
        )}
        <p className="field-hint">{s.privacy}</p>
      </div>

      <ToolFooter tool={TOOL} credits="rnnoise" how={s.how} faq={s.faq} />
    </section>
  );
}
