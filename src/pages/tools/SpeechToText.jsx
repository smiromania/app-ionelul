import { useEffect, useMemo, useRef, useState } from 'react';
import { TbClipboardCopy, TbDownload, TbFileMusic, TbLanguage, TbLoader2, TbMicrophone, TbPlayerStop, TbPlayerStopFilled, TbWaveSine } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveText } from '../../tools/files';
import { LANGUAGES, SPEECH_MODELS } from '../../tools/speech/models';
import { clock, normalizeChunks, toSrt, toText, toTimestamped, toVtt } from '../../tools/speech/subtitles';
import { LANGUAGES as TRANSLATE_LANGUAGES, M2M, detectLanguage, route, routeSize } from '../../tools/translate/languages';
import JobPip from '../../components/tool/JobPip';

const TOOL = tools.find((tool) => tool.id === 'speech-to-text');
const ACCEPT = 'audio/*,video/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.webm,.mp4,.mov,.mkv,.amr,.3gp';
/** Longest audio accepted: decoding keeps it all in memory (16 kHz mono, ~230 MB per hour). */
const MAX_SECONDS = 3 * 3600;

function formatTime(seconds, d) {
  if (!Number.isFinite(seconds)) return '…';
  const s = Math.max(1, Math.round(seconds));
  return s < 60 ? d.seconds.replace('{n}', s) : d.minutes.replace('{n}', Math.ceil(s / 60));
}

export default function SpeechToText() {
  const { locale, t } = useI18n();
  const s = t.speech;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('file');
  const [audio, setAudio] = useState(null); // { url, name, samples, duration }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [recording, setRecording] = useState(null); // { started }
  const [now, setNow] = useState(0);
  const [options, setOptions] = useState({ model: 'base', language: '', task: 'transcribe', denoise: false });
  const [status, setStatus] = useState({ stage: 'idle' });
  const [partial, setPartial] = useState('');
  const [result, setResult] = useState(null); // { chunks, text }
  const [text, setText] = useState('');
  const [notice, setNotice] = useState(null);
  const [subSource, setSubSource] = useState('');
  const [subTarget, setSubTarget] = useState(() => (locale === 'en' ? 'ro' : locale));
  const [translated, setTranslated] = useState(null); // { lang, chunks }
  const [subStatus, setSubStatus] = useState(null); // null | { stage: 'download', pct } | { stage: 'running', done, total } | { stage: 'error' }
  useJobActivity(
    recording !== null || ['download', 'denoise', 'running'].includes(status.stage) || (subStatus !== null && subStatus.stage !== 'error'),
  );
  const translatorRef = useRef(null);

  const transcriberRef = useRef(null);
  const recorderRef = useRef(null);
  const audioRef = useRef(null);
  const startRef = useRef(0);

  useEffect(
    () => () => {
      transcriberRef.current?.terminate();
      translatorRef.current?.terminate();
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  // Recording clock.
  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [recording]);

  const languageNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: 'language' });
    } catch {
      return null;
    }
  }, [locale]);

  async function loadBlob(blob, name) {
    setError(null);
    setLoading(true);
    try {
      const { decodeAudio } = await import('../../tools/speech/audio');
      const { samples, duration } = await decodeAudio(blob);
      if (duration > MAX_SECONDS) throw Object.assign(new Error('too long'), { code: 'tooLong' });
      if (!samples.length) throw new Error('empty');
      setAudio((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { url: URL.createObjectURL(blob), name, samples, duration };
      });
      setResult(null);
      setText('');
      setStatus({ stage: 'idle' });
    } catch (e) {
      console.error(e);
      setError(e.code === 'tooLong' ? s.errors.tooLong : s.errors.decode);
    } finally {
      setLoading(false);
    }
  }

  async function startRecording() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const recorder = new MediaRecorder(stream);
      const parts = [];
      recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(parts, { type: recorder.mimeType || 'audio/webm' });
        loadBlob(blob, `${s.recordingName} ${new Date().toLocaleTimeString(intlLocale(locale))}`);
      };
      recorder.start(1000);
      recorderRef.current = recorder;
      setNow(Date.now());
      setRecording({ started: Date.now() });
    } catch (e) {
      console.error(e);
      setError(e.name === 'NotAllowedError' ? s.errors.micDenied : s.errors.mic);
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(null);
  }

  async function transcribe() {
    setStatus({ stage: 'download', loaded: 0, total: 0 });
    setPartial('');
    try {
      if (!transcriberRef.current) {
        const { createTranscriber } = await import('../../tools/speech/client');
        transcriberRef.current = createTranscriber({
          onDownload: ({ loaded, total }) => setStatus((st) => (st.stage === 'download' ? { stage: 'download', loaded, total } : st)),
          onProgress: ({ done, total }) => {
            if (done === 0) startRef.current = performance.now();
            const elapsed = (performance.now() - startRef.current) / 1000;
            setStatus({ stage: 'running', done, total, eta: done ? (elapsed / done) * (total - done) : Infinity });
          },
          onPartial: setPartial,
        });
      }
      let samples = audio.samples.slice();
      if (options.denoise) {
        setStatus({ stage: 'denoise' });
        const { denoise } = await import('../../tools/denoise/denoise');
        samples = await denoise(samples, 16000);
        setStatus({ stage: 'download', loaded: 0, total: 0 });
      }
      const output = await transcriberRef.current.transcribe(options.model, samples, {
        language: options.language || null,
        task: options.task,
      });
      const chunks = normalizeChunks(output.chunks, audio.duration);
      setResult({ chunks, model: options.model, language: options.task === 'translate' ? 'en' : output.language || options.language });
      setTranslated(null);
      setSubSource('');
      setText(chunks.length ? toText(chunks) : output.text.trim());
      setStatus({ stage: 'done', seconds: (performance.now() - startRef.current) / 1000 });
    } catch (e) {
      if (e.message === 'cancelled') return;
      console.error(e);
      setStatus({ stage: 'error' });
    }
  }

  /** The subtitles' text through the translator, segment by segment, so the timings stay. */
  async function translateSubtitles(from) {
    setTranslated(null);
    setSubStatus({ stage: 'running', done: 0, total: 0 });
    try {
      if (!translatorRef.current) {
        const { createTranslator } = await import('../../tools/translate/client');
        translatorRef.current = createTranslator({
          onDownload: ({ loaded, total }) => setSubStatus({ stage: 'download', pct: Math.round((loaded / total) * 100) }),
          onProgress: ({ done, total }) => setSubStatus({ stage: 'running', done, total }),
        });
      }
      const texts = await translatorRef.current.translate(
        result.chunks.map((chunk) => chunk.text),
        route(from, subTarget),
      );
      setTranslated({ lang: subTarget, chunks: result.chunks.map((chunk, i) => ({ ...chunk, text: texts[i] })) });
      setSubStatus(null);
    } catch (e) {
      if (e.message === 'cancelled') return;
      console.error(e);
      setSubStatus({ stage: 'error' });
    }
  }

  function stopTranslating() {
    translatorRef.current?.terminate();
    translatorRef.current = null;
    setSubStatus(null);
  }

  function cancel() {
    transcriberRef.current?.terminate();
    transcriberRef.current = null;
    setStatus({ stage: 'idle' });
  }

  const flash = async (value) => {
    setNotice((await copyText(value)) ? t.textCommon.copied : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  };

  const busy = status.stage === 'download' || status.stage === 'running' || status.stage === 'denoise';
  const subBusy = subStatus && subStatus.stage !== 'error';
  const detectedSource = result ? (TRANSLATE_LANGUAGES.includes(result.language) ? result.language : detectLanguage(text)) : null;
  const subFrom = subSource || detectedSource;
  const subSteps = subFrom && subFrom !== subTarget ? route(subFrom, subTarget) : [];
  const base = (audio?.name ?? 'transcript').replace(/\.[^.]+$/, '');
  const exports = result
    ? [
        ['txt', s.exports.txt, () => saveText(text, `${base}.txt`)],
        ['timestamps', s.exports.timestamps, () => saveText(toTimestamped(result.chunks), `${base}-timestamps.txt`)],
        ['srt', s.exports.srt, () => saveText(toSrt(result.chunks), `${base}.srt`, 'application/x-subrip')],
        ['vtt', s.exports.vtt, () => saveText(toVtt(result.chunks), `${base}.vtt`, 'text/vtt')],
        ['json', s.exports.json, () => saveText(JSON.stringify(result.chunks, null, 2), `${base}.json`, 'application/json')],
      ]
    : [];

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented scan-modes" role="tablist" aria-label={s.sourceLabel}>
            {[
              ['file', TbFileMusic, s.modes.file],
              ['record', TbMicrophone, s.modes.record],
            ].map(([id, Icon, label]) => (
              <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} disabled={!!recording || busy} onClick={() => setMode(id)}>
                <Icon aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          {mode === 'file' ? (
            <FileDrop
              onFiles={([file]) => loadBlob(file, file.name)}
              accept={ACCEPT}
              icon={TbWaveSine}
              title={s.drop.title}
              hint={s.drop.hint}
              formats={s.drop.formats}
              busyLabel={loading ? s.decoding : busy ? s.busy : undefined}
              error={error ?? undefined}
            />
          ) : (
            <div className="stt-record panel-group">
              {recording ? (
                <>
                  <p className="stt-record__time" role="timer">
                    <span className="stt-dot" aria-hidden="true" /> {clock((now - recording.started) / 1000)}
                  </p>
                  <button type="button" className="contact-btn" onClick={stopRecording}>
                    <TbPlayerStopFilled aria-hidden="true" /> {s.record.stop}
                  </button>
                </>
              ) : (
                <>
                  <p className="field-hint">{s.record.hint}</p>
                  <button type="button" className="contact-btn" onClick={startRecording} disabled={busy || loading}>
                    <TbMicrophone aria-hidden="true" /> {s.record.start}
                  </button>
                </>
              )}
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
            </div>
          )}

          {audio && (
            <div className="stt-audio">
              <p className="field-hint">
                <strong>{audio.name}</strong> · {clock(audio.duration)}
              </p>
              <audio ref={audioRef} controls src={audio.url} preload="metadata" />
            </div>
          )}

          {busy && partial && (
            <p className="stt-partial" aria-live="polite">
              {partial}
            </p>
          )}

          {result && (
            <div className="stt-result">
              <div className="field">
                <label htmlFor="stt-text">{s.transcript}</label>
                <textarea id="stt-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} lang={result.language || undefined} />
                <small className="field-hint">{s.editHint}</small>
              </div>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => flash(text)}>
                  <TbClipboardCopy aria-hidden="true" /> {t.textCommon.copy}
                </button>
                {exports.map(([key, label, run]) => (
                  <button key={key} type="button" className="social-btn" onClick={run}>
                    <TbDownload aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
              {notice && (
                <p className="field-hint" role="status">
                  {notice}
                </p>
              )}
              {result.chunks.length > 0 && (
                <div className="panel-group">
                  <h2 className="panel-group__title">{s.segments}</h2>
                  <ol className="stt-segments">
                    {result.chunks.map((chunk, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          title={s.seek}
                          onClick={() => {
                            if (!audioRef.current) return;
                            audioRef.current.currentTime = chunk.start;
                            audioRef.current.play().catch(() => {});
                          }}
                        >
                          <span className="stt-stamp">{clock(chunk.start)}</span>
                          <span>{chunk.text}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              <div className="panel-group">
                <h2 className="panel-group__title">{s.subtitles.heading}</h2>
                <p className="field-hint">{s.subtitles.hint}</p>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="stt-sub-from">{s.subtitles.from}</label>
                    <select id="stt-sub-from" value={subFrom ?? ''} disabled={subBusy} onChange={(e) => setSubSource(e.target.value)}>
                      {!subFrom && <option value="">{s.subtitles.pick}</option>}
                      {TRANSLATE_LANGUAGES.map((code) => (
                        <option key={code} value={code}>
                          {languageNames?.of(code) ?? code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="stt-sub-to">{s.subtitles.to}</label>
                    <select id="stt-sub-to" value={subTarget} disabled={subBusy} onChange={(e) => setSubTarget(e.target.value)}>
                      {TRANSLATE_LANGUAGES.map((code) => (
                        <option key={code} value={code}>
                          {languageNames?.of(code) ?? code}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {subSteps.length > 0 && <p className="field-hint">{(subSteps[0].model === M2M ? s.subtitles.sizeLarge : s.subtitles.size).replace('{mb}', routeSize(subSteps))}</p>}
                {subBusy ? (
                  <div className="up-progress" role="status">
                    <p className="field-hint">
                      <TbLoader2 className="spin" aria-hidden="true" />{' '}
                      {subStatus.stage === 'download'
                        ? s.subtitles.downloading.replace('{pct}', subStatus.pct)
                        : s.subtitles.running.replace('{done}', subStatus.done).replace('{total}', subStatus.total || result.chunks.length)}
                    </p>
                    <button type="button" className="social-btn" onClick={stopTranslating}>
                      <TbPlayerStop aria-hidden="true" /> {s.cancel}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="contact-btn" onClick={() => translateSubtitles(subFrom)} disabled={!subSteps.length || !result.chunks.length}>
                    <TbLanguage aria-hidden="true" /> {s.subtitles.run}
                  </button>
                )}
                {subStatus?.stage === 'error' && <p className="form-status form-status--error">{s.subtitles.error}</p>}
                {translated && (
                  <>
                    <div className="field">
                      <label htmlFor="stt-translated">{s.subtitles.result.replace('{language}', languageNames?.of(translated.lang) ?? translated.lang)}</label>
                      <textarea id="stt-translated" rows={8} value={toText(translated.chunks)} readOnly lang={translated.lang} />
                    </div>
                    <div className="tool-actions">
                      {[
                        ['txt', s.exports.txt, () => saveText(toText(translated.chunks), `${base}-${translated.lang}.txt`)],
                        ['srt', s.exports.srt, () => saveText(toSrt(translated.chunks), `${base}-${translated.lang}.srt`, 'application/x-subrip')],
                        ['vtt', s.exports.vtt, () => saveText(toVtt(translated.chunks), `${base}-${translated.lang}.vtt`, 'text/vtt')],
                      ].map(([key, label, run]) => (
                        <button key={key} type="button" className="social-btn" onClick={run}>
                          <TbDownload aria-hidden="true" /> {label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.settings}</legend>
            <div className="field">
              <span className="field-label">{s.model}</span>
              <div className="up-models" role="radiogroup">
                {Object.entries(SPEECH_MODELS).map(([key, { mb }]) => (
                  <label key={key} className={`up-model${options.model === key ? ' active' : ''}`}>
                    <input
                      type="radio"
                      name="stt-model"
                      className="visually-hidden"
                      checked={options.model === key}
                      disabled={busy}
                      onChange={() => setOptions((o) => ({ ...o, model: key }))}
                    />
                    <strong>
                      {s.models[key].name} <span className="stt-mb">{mb} MB</span>
                    </strong>
                    <span>{s.models[key].text}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="stt-lang">{s.language}</label>
              <select id="stt-lang" value={options.language} disabled={busy} onChange={(e) => setOptions((o) => ({ ...o, language: e.target.value }))}>
                <option value="">{s.autoDetect}</option>
                {LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {languageNames?.of(code) ?? code}
                  </option>
                ))}
              </select>
              <small className="field-hint">{s.languageHint}</small>
            </div>
            <label className="check-field">
              <input
                type="checkbox"
                checked={options.task === 'translate'}
                disabled={busy}
                onChange={(e) => setOptions((o) => ({ ...o, task: e.target.checked ? 'translate' : 'transcribe' }))}
              />
              {s.translate}
            </label>
            <label className="check-field">
              <input type="checkbox" checked={options.denoise} disabled={busy} onChange={(e) => setOptions((o) => ({ ...o, denoise: e.target.checked }))} />
              {s.denoise}
            </label>
            <small className="field-hint">{s.denoiseHint}</small>

            {busy ? (
              <div className="up-progress" role="status">
                <div className="wc-bar">
                  <span
                    style={{
                      width: `${status.stage === 'denoise' ? 2 : status.stage === 'download' ? (status.total ? (status.loaded / status.total) * 100 : 2) : (status.done / status.total) * 100}%`,
                    }}
                  />
                </div>
                <p className="field-hint">
                  {status.stage === 'denoise'
                    ? s.denoising
                    : status.stage === 'download'
                    ? s.downloading.replace('{mb}', Math.round((status.total || 0) / 1e6) || SPEECH_MODELS[options.model].mb)
                    : status.total > 1
                      ? s.running.replace('{done}', status.done).replace('{total}', status.total).replace('{eta}', formatTime(status.eta, s.time))
                      : s.runningShort}
                </p>
                <button type="button" className="social-btn" onClick={cancel}>
                  <TbPlayerStop aria-hidden="true" /> {s.cancel}
                </button>
                {status.stage === 'running' && status.total > 1 && (
                  <JobPip
                    value={status.done / status.total}
                    text={s.running.replace('{done}', status.done).replace('{total}', status.total).replace('{eta}', formatTime(status.eta, s.time))}
                  />
                )}
              </div>
            ) : (
              <button type="button" className="contact-btn" onClick={transcribe} disabled={!audio || loading || !!recording}>
                <TbWaveSine aria-hidden="true" /> {result ? s.again : s.start}
              </button>
            )}
            {status.stage === 'error' && <p className="form-status form-status--error">{s.errors.failed}</p>}
            {status.stage === 'done' && <p className="field-hint">{s.doneIn.replace('{t}', formatTime(status.seconds, s.time))}</p>}
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="whisper" how={s.how} faq={s.faq} />
    </section>
  );
}
