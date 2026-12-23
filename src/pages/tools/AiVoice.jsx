import { useEffect, useMemo, useRef, useState } from 'react';
import { TbDownload, TbFileText, TbSpeakerphone } from 'react-icons/tb';
import AiJob from '../../components/tool/AiJob';
import RangeField from '../../components/tool/RangeField';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { isLowMemoryDevice } from '../../tools/device';
import { saveBlob, saveText } from '../../tools/files';
import { clock, toSrt } from '../../tools/speech/subtitles';
import { encodeAudio } from '../../tools/stems/audio';
import { DOCUMENT_ACCEPT, extractText } from '../../tools/translate/extract';
import { LANGUAGES, LICENSE_URL, VOICES } from '../../tools/voice/model';
import { TAGS, parseScript } from '../../tools/voice/script';

const TOOL = tools.find((tool) => tool.id === 'ai-voice-generator');
const STEPS = { fast: 5, balanced: 8, best: 16 };
const MAX_CHARS = 20000;

export default function AiVoice() {
  const { locale, t } = useI18n();
  const s = t.aiVoice;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [text, setText] = useState('');
  const [options, setOptions] = useState({ lang: LANGUAGES.includes(locale) ? locale : 'en', voice: 'F1', speed: 1, quality: 'balanced', pause: 0.3 });
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { url, samples, rate, cues }
  const [saving, setSaving] = useState(false);
  const voice = useRef(null);
  const set = (key) => (value) => setOptions((current) => ({ ...current, [key]: value }));

  useEffect(() => () => voice.current?.terminate(), []);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  const languages = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    return LANGUAGES.map((code) => [code, names.of(code)]).sort((a, b) => a[1].localeCompare(b[1], locale));
  }, [locale]);
  const parts = useMemo(() => parseScript(text, options), [text, options]);

  async function run(script) {
    setError(null);
    setJob({ stage: 'starting' });
    try {
      const { createVoice } = await import('../../tools/voice/client');
      voice.current ??= createVoice((event) => {
        if (event.type === 'download') setJob(event.loaded < event.total ? { stage: 'download', loaded: event.loaded, total: event.total } : { stage: 'starting' });
        else setJob({ stage: 'working', share: event.done / event.total });
      });
      const { samples, rate, cues } = await voice.current.speak({ parts: script, lang: options.lang, speed: options.speed, steps: STEPS[options.quality], pause: options.pause });
      const wav = await encodeAudio([samples], rate, 'wav');
      setResult({ url: URL.createObjectURL(wav), wav, samples, rate, cues });
    } catch (runError) {
      if (runError.message !== 'cancelled') {
        console.error(runError);
        setError(t.aiJob.error);
      }
    } finally {
      setJob(null);
    }
  }

  function cancel() {
    voice.current?.terminate();
    voice.current = null;
  }

  async function open(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    setError(null);
    try {
      setText((await extractText(file)).slice(0, MAX_CHARS));
    } catch (openError) {
      console.error(openError);
      setError(s.errors.file);
    }
  }

  async function saveMp3() {
    setSaving(true);
    try {
      saveBlob(await encodeAudio([result.samples], result.rate, 'mp3'), 'voice.mp3');
    } catch (saveError) {
      console.error(saveError);
      setError(t.aiJob.error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <TextEditor id="aiv-text" label={s.label} value={text} onChange={(value) => setText(value.slice(0, MAX_CHARS))} rows={12} placeholder={s.placeholder} />
          <p className="field-hint">
            {s.count.replace('{n}', text.length).replace('{max}', MAX_CHARS)} · {s.dialogue}
          </p>
          <div className="tool-actions">
            {TAGS.map((tag) => (
              <button key={tag} type="button" className="social-btn" onClick={() => setText((current) => `${current}${current && !/\s$/.test(current) ? ' ' : ''}<${tag}> `)}>
                + {s.tags[tag]}
              </button>
            ))}
            <label className="social-btn">
              <TbFileText aria-hidden="true" /> {s.open}
              <input type="file" accept={DOCUMENT_ACCEPT} className="visually-hidden" onChange={open} />
            </label>
          </div>
          {error && (
            <p className="form-status form-status--error" role="alert">
              {error}
            </p>
          )}
          {result && (
            <div className="stt-result panel-group">
              <h2 className="panel-group__title">{s.result}</h2>
              <audio controls src={result.url} className="vr-audio" />
              <p className="field-hint">{clock(result.samples.length / result.rate)}</p>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={saveMp3} disabled={saving}>
                  <TbDownload aria-hidden="true" /> {t.screenRecorder.download.replace('{format}', 'MP3')}
                </button>
                <button type="button" className="social-btn" onClick={() => saveBlob(result.wav, 'voice.wav')}>
                  <TbDownload aria-hidden="true" /> {t.screenRecorder.download.replace('{format}', 'WAV')}
                </button>
                <button type="button" className="social-btn" onClick={() => saveText(toSrt(result.cues), 'voice.srt', 'application/x-subrip')}>
                  <TbDownload aria-hidden="true" /> {t.screenRecorder.download.replace('{format}', 'SRT')}
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.voice}</legend>
            <div className="field">
              <label htmlFor="aiv-lang">{t.speech.language}</label>
              <select id="aiv-lang" value={options.lang} onChange={(e) => set('lang')(e.target.value)}>
                {languages.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="aiv-voice">{s.voice}</label>
              <select id="aiv-voice" value={options.voice} onChange={(e) => set('voice')(e.target.value)}>
                {VOICES.map((id) => (
                  <option key={id} value={id}>
                    {s[id[0] === 'F' ? 'female' : 'male'].replace('{n}', id[1])} ({id})
                  </option>
                ))}
              </select>
            </div>
            <RangeField label={s.speed} value={options.speed} min={0.7} max={1.6} step={0.05} unit="×" onChange={set('speed')} />
            <RangeField label={s.pause} value={options.pause} min={0} max={2} step={0.1} unit=" s" onChange={set('pause')} />
            <div className="field">
              <label htmlFor="aiv-quality">{t.imageTools.quality}</label>
              <select id="aiv-quality" value={options.quality} onChange={(e) => set('quality')(e.target.value)}>
                {Object.keys(STEPS).map((key) => (
                  <option key={key} value={key}>
                    {s.qualities[key]}
                  </option>
                ))}
              </select>
            </div>
            {isLowMemoryDevice() && <p className="field-hint">{t.aiJob.lowMemory}</p>}
            {job ? (
              <AiJob job={job} onCancel={cancel} />
            ) : (
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={() => run(parts)} disabled={!parts.length}>
                  <TbSpeakerphone aria-hidden="true" /> {s.run}
                </button>
                <button type="button" className="social-btn" onClick={() => run(parts.slice(0, parts.findIndex((part) => part.text) + 1 || 1))} disabled={parts.length < 2}>
                  {s.preview}
                </button>
              </div>
            )}
            <p className="field-hint">{s.sizeHint}</p>
            <p className="field-hint">
              {s.rules}{' '}
              <a href={LICENSE_URL} target="_blank" rel="noreferrer" className="link-normal">
                {s.rulesLink}
              </a>
            </p>
          </fieldset>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="supertonic" how={s.how} faq={s.faq} />
    </section>
  );
}
