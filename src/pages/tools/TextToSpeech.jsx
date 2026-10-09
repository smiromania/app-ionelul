import { useEffect, useMemo, useRef, useState } from 'react';
import { TbPlayerPause, TbPlayerPlay, TbPlayerStopFilled } from 'react-icons/tb';
import RangeField from '../../components/tool/RangeField';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { chunkText, sortVoices } from '../../tools/speech/synth';

const TOOL = tools.find((tool) => tool.id === 'text-to-speech');

export default function TextToSpeech() {
  const { locale, t } = useI18n();
  const s = t.textToSpeech;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [text, setText] = useState('');
  const [voices, setVoices] = useState([]);
  const [voiceUri, setVoiceUri] = useState('');
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [status, setStatus] = useState('idle'); // idle | playing | paused
  const run = useRef(0); // identifies the current playback, so a stopped one can't start the next piece

  const supported = typeof window === 'undefined' || 'speechSynthesis' in window;

  useEffect(() => {
    if (!('speechSynthesis' in window)) return undefined;
    const synth = window.speechSynthesis;
    const counter = run;
    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener('voiceschanged', load);
    return () => {
      synth.removeEventListener('voiceschanged', load);
      counter.current++;
      synth.cancel();
    };
  }, []);

  const sorted = useMemo(() => sortVoices(voices, intlLocale(locale)), [voices, locale]);
  const chosen = sorted.find((voice) => voice.voiceURI === voiceUri) ?? sorted[0] ?? null;

  function speak() {
    const synth = window.speechSynthesis;
    if (status === 'paused') {
      synth.resume();
      setStatus('playing');
      return;
    }
    const pieces = chunkText(text);
    if (!pieces.length) return;
    synth.cancel();
    const id = ++run.current;
    setStatus('playing');
    const next = (index) => {
      if (id !== run.current) return;
      if (index >= pieces.length) {
        setStatus('idle');
        return;
      }
      const utterance = new SpeechSynthesisUtterance(pieces[index]);
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      }
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.onend = () => next(index + 1);
      utterance.onerror = (event) => {
        // "canceled" and "interrupted" are our own stop.
        if (id === run.current && event.error !== 'canceled' && event.error !== 'interrupted') setStatus('idle');
      };
      synth.speak(utterance);
    };
    next(0);
  }

  function pause() {
    window.speechSynthesis.pause();
    setStatus('paused');
  }

  function stop() {
    run.current++;
    window.speechSynthesis.cancel();
    setStatus('idle');
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!supported ? (
        <p className="form-status form-status--error" role="alert">
          {s.unsupported}
        </p>
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <TextEditor id="tts-text" label={s.label} value={text} onChange={setText} rows={14} placeholder={s.placeholder} />
            <div className="tool-actions">
              {status !== 'playing' ? (
                <button type="button" className="contact-btn" onClick={speak} disabled={!text.trim()}>
                  <TbPlayerPlay aria-hidden="true" /> {status === 'paused' ? s.resume : s.play}
                </button>
              ) : (
                <button type="button" className="contact-btn" onClick={pause}>
                  <TbPlayerPause aria-hidden="true" /> {s.pause}
                </button>
              )}
              <button type="button" className="social-btn" onClick={stop} disabled={status === 'idle'}>
                <TbPlayerStopFilled aria-hidden="true" /> {s.stop}
              </button>
            </div>
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.voice}</legend>
              <div className="field">
                <label htmlFor="tts-voice">{s.voice}</label>
                <select id="tts-voice" value={chosen?.voiceURI ?? ''} onChange={(e) => setVoiceUri(e.target.value)} disabled={!sorted.length}>
                  {sorted.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
                {!sorted.length && <small className="field-hint">{s.noVoices}</small>}
              </div>
              <RangeField label={s.rate} value={rate} min={0.5} max={2} step={0.1} unit="×" onChange={setRate} />
              <RangeField label={s.pitch} value={pitch} min={0.5} max={2} step={0.1} unit="×" onChange={setPitch} />
              <p className="field-hint">{s.changeNote}</p>
              <p className="field-hint">{s.noFile}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
