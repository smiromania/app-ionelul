import { useEffect, useMemo, useRef, useState } from 'react';
import { TbDownload, TbFileText, TbLanguage, TbMovie, TbPlus, TbTextCaption, TbTrash } from 'react-icons/tb';
import AiJob from '../../components/tool/AiJob';
import FileDrop from '../../components/tool/FileDrop';
import HexColorField from '../../components/tool/HexColorField';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { isLowMemoryDevice } from '../../tools/device';
import { readTextFile, saveBlob, saveText } from '../../tools/files';
import { FONTS } from '../../tools/image/text';
import { loadScriptFont } from '../../tools/pdf/signature';
import { LANGUAGES, SPEECH_MODELS } from '../../tools/speech/models';
import { SPEAKERS_MB } from '../../tools/speakers/diarize';
import { MAX_SPEAKERS, assignSpeakers } from '../../tools/speakers/speakers';
import { normalizeChunks, toSrt, toVtt } from '../../tools/speech/subtitles';
import { HIGHLIGHTS, PRESETS, SPEAKER_COLORS, drawCaption, parseSubtitles, toCaptions } from '../../tools/subtitles/style';
import { LANGUAGES as TARGETS, detectLanguage, route, routeSize } from '../../tools/translate/languages';

const TOOL = tools.find((tool) => tool.id === 'auto-subtitles');
const ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv';
const MAX_SECONDS = 3600;
let nextId = 1;
const withIds = (segments) => segments.map((segment) => ({ ...segment, id: nextId++ }));
const round = (value) => Math.round(value * 100) / 100;

export default function AutoSubtitles() {
  const { locale, t } = useI18n();
  const s = t.autoSubtitles;
  const sp = t.speech;
  const c = t.textOnImage;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { file, url, name, info }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [options, setOptions] = useState({ model: 'base', language: '', speakers: false, count: 0 });
  const [segments, setSegments] = useState([]); // [{ id, text, start, end, speaker? }]
  const [people, setPeople] = useState([]); // [{ name, color }], by segment.speaker
  const [showNames, setShowNames] = useState(false);
  const [spoken, setSpoken] = useState(null);
  const [target, setTarget] = useState(locale === 'en' ? 'ro' : 'en');
  const [style, setStyle] = useState({ ...PRESETS.social, position: 78 });
  const [preset, setPreset] = useState('social');
  const [job, setJob] = useState(null); // { kind, stage, ... }
  const [result, setResult] = useState(null); // { url, blob }
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const cancelJob = useRef(null);

  useEffect(() => {
    loadScriptFont().catch(() => {});
    return () => cancelJob.current?.();
  }, []);
  useEffect(
    () => () => {
      if (video) {
        URL.revokeObjectURL(video.url);
        video.info.dispose();
      }
    },
    [video],
  );
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  const sorted = useMemo(() => [...segments].sort((a, b) => a.start - b.start), [segments]);
  // The subtitles as they are shown and saved, with the speakers' names and colours.
  const lines = useMemo(
    () =>
      sorted.map((segment) => {
        const person = people[segment.speaker];
        if (!person) return segment;
        const name = person.name.trim();
        return { ...segment, color: person.color, text: showNames && name ? `${name}: ${segment.text}` : segment.text };
      }),
    [sorted, people, showNames],
  );
  const captions = useMemo(() => toCaptions(lines, style.words), [lines, style.words]);

  // The captions are drawn over the player, frame by frame, as they will be on the export.
  useEffect(() => {
    if (!video) return undefined;
    let frame = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const width = Math.min(1280, video.info.width);
      const height = Math.round((width * video.info.height) / video.info.width);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, width, height);
      drawCaption(ctx, width, height, captions, style, videoRef.current.currentTime);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [video, captions, style]);

  const edited = (next) => {
    setSegments(next);
    setResult(null);
  };

  async function load([file]) {
    setError(null);
    setLoading(true);
    try {
      const { openVideo } = await import('../../tools/video-watermark/video');
      const info = await openVideo(file);
      if (!info?.decodable) throw new Error('unreadable');
      if (info.duration > MAX_SECONDS) {
        info.dispose();
        throw Object.assign(new Error('too long'), { code: 'tooLong' });
      }
      setVideo({ file, info, url: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, '') });
      setSegments([]);
      setPeople([]);
      setResult(null);
      setSpoken(null);
    } catch (loadError) {
      console.error(loadError);
      setError(loadError.code === 'tooLong' ? s.errors.tooLong : t.videoToGif.unreadable);
    } finally {
      setLoading(false);
    }
  }

  /** Runs `work(update)` as the current job; `update` changes its progress. */
  async function run(kind, message, work) {
    setError(null);
    setJob({ kind, stage: 'starting' });
    try {
      await work((next) => setJob((current) => current && { kind, ...next }));
    } catch (runError) {
      if (runError.message !== 'cancelled' && runError.name !== 'ConversionCanceledError') {
        console.error(runError);
        setError(s.errors[runError.code] ?? message);
      }
    } finally {
      cancelJob.current = null;
      setJob(null);
    }
  }
  const download = ({ loaded, total }) => (total && loaded < total ? { stage: 'download', loaded, total } : { stage: 'starting' });

  /** Finds who says each line. The subtitles stay even if this fails. */
  async function tellApart(chunks, samples, update) {
    update({ stage: 'starting' });
    let turns;
    try {
      const { findSpeakers } = await import('../../tools/speakers/client');
      const search = findSpeakers(samples, {
        cuts: chunks.map((chunk) => chunk.start),
        count: options.count,
        onDownload: (event) => update(download(event)),
        onProgress: (share) => update({ stage: 'working', share }),
      });
      cancelJob.current = search.cancel;
      turns = await search.turns;
    } catch (speakersError) {
      throw speakersError.message === 'cancelled' ? speakersError : Object.assign(speakersError, { code: 'speakers' });
    }
    const found = new Set(turns.map((turn) => turn.speaker)).size;
    if (found < 2) throw Object.assign(new Error('one speaker'), { code: 'oneSpeaker' });
    edited(withIds(assignSpeakers(chunks, turns)));
    setPeople(SPEAKER_COLORS.slice(0, found).map((color, i) => ({ name: s.speaker.replace('{n}', i + 1), color })));
  }

  const transcribe = () =>
    run('speech', sp.errors.failed, async (update) => {
      if (!video.info.hasAudio) throw Object.assign(new Error('no sound'), { code: 'silent' });
      const [{ decodeAudio }, { createTranscriber }] = await Promise.all([import('../../tools/speech/audio'), import('../../tools/speech/client')]);
      const transcriber = createTranscriber({
        onDownload: (event) => update(download(event)),
        onProgress: ({ done, total }) => update({ stage: 'working', share: done / total }),
      });
      let canceled = false;
      cancelJob.current = () => {
        canceled = true;
        transcriber.terminate();
      };
      try {
        const { samples, duration } = await decodeAudio(video.file);
        if (canceled) return;
        const copy = options.speakers ? samples.slice() : null;
        const output = await transcriber.transcribe(options.model, samples, { language: options.language || null, task: 'transcribe' });
        const chunks = normalizeChunks(output.chunks, duration);
        if (!chunks.length) throw Object.assign(new Error('no speech'), { code: 'silent' });
        edited(withIds(chunks));
        setPeople([]);
        setSpoken(output.language || options.language || null);
        if (copy) await tellApart(chunks, copy, update);
      } finally {
        transcriber.terminate();
      }
    });

  const from = TARGETS.includes(spoken) ? spoken : detectLanguage(segments.map((segment) => segment.text).join(' '));
  const steps = from && from !== target ? route(from, target, { lowMemory: isLowMemoryDevice() }) : null;

  const translate = () =>
    run('translate', sp.subtitles.error, async (update) => {
      const { createTranslator } = await import('../../tools/translate/client');
      const translator = createTranslator({
        onDownload: (event) => update(download(event)),
        onProgress: ({ done, total }) => update({ stage: 'working', share: done / total }),
      });
      cancelJob.current = () => translator.terminate();
      try {
        const texts = await translator.translate(
          sorted.map((segment) => segment.text),
          steps,
        );
        edited(sorted.map((segment, i) => ({ ...segment, text: texts[i] })));
        setSpoken(target);
      } finally {
        translator.terminate();
      }
    });

  const exportVideo = () =>
    run('export', s.errors.export, async (update) => {
      videoRef.current.pause();
      const { prepareExport } = await import('../../tools/video-watermark/video');
      const { width, height } = video.info;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const renderer = {
        width,
        height,
        render(draw, time) {
          draw(ctx);
          drawCaption(ctx, width, height, captions, style, time);
          return canvas;
        },
      };
      const work = await prepareExport(video.file, { renderer, onProgress: (share) => update({ stage: 'working', share }) });
      let canceled = false;
      cancelJob.current = () => {
        canceled = true;
        work.cancel();
      };
      let blob;
      try {
        ({ blob } = await work.run());
      } catch (exportError) {
        throw canceled ? new Error('cancelled') : exportError;
      }
      setResult({ blob, url: URL.createObjectURL(blob) });
    });

  async function importFile(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    const found = parseSubtitles(await readTextFile(file));
    setError(found.length ? null : s.errors.file);
    if (found.length) {
      edited(withIds(found));
      setPeople([]);
      setSpoken(null);
    }
  }

  const change = (id, patch) => edited(segments.map((segment) => (segment.id === id ? { ...segment, ...patch } : segment)));
  function add() {
    const start = round(videoRef.current.currentTime);
    edited([...segments, ...withIds([{ text: c.newText, start, end: round(Math.min(video.info.duration, start + 2)), speaker: people.length ? (sorted.findLast((segment) => segment.start <= start)?.speaker ?? 0) : undefined }])]);
  }
  function changePerson(index, patch) {
    setPeople(people.map((person, i) => (i === index ? { ...person, ...patch } : person)));
    setResult(null);
  }
  const set = (key) => (value) => {
    setStyle((current) => ({ ...current, [key]: value }));
    setResult(null);
    if (key !== 'position') setPreset(null);
  };

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <FileDrop
          onFiles={load}
          accept={ACCEPT}
          icon={TbMovie}
          title={t.videoToGif.drop}
          hint={t.videoToGif.dropHint}
          formats={t.videoToGif.formats}
          busyLabel={loading ? sp.decoding : undefined}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <div className="sub-player" style={{ aspectRatio: `${video.info.width} / ${video.info.height}`, maxWidth: `calc(65vh * ${video.info.width / video.info.height})` }}>
              <video ref={videoRef} src={video.url} controls playsInline />
              <canvas ref={canvasRef} aria-hidden="true" />
            </div>
            {error && (
              <p className="form-status form-status--error" role="alert">
                {error}
              </p>
            )}

            {result && (
              <div className="panel-group">
                <h2 className="panel-group__title">{s.ready}</h2>
                <video src={result.url} controls playsInline className="sub-result" />
                <div className="tool-actions">
                  <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${video.name}-subtitles.mp4`)}>
                    <TbDownload aria-hidden="true" /> {s.saveVideo}
                  </button>
                </div>
              </div>
            )}

            <div className="panel-group">
              <h2 className="panel-group__title">{s.subtitles}</h2>
              <p className="field-hint">{segments.length ? s.editHint : s.empty}</p>
              <ol className="sub-list">
                {sorted.map((segment, i) => (
                  <li key={segment.id}>
                    <div className="sub-times">
                      {['start', 'end'].map((key) => (
                        <input
                          key={key}
                          type="number"
                          min={0}
                          step={0.1}
                          value={round(segment[key])}
                          aria-label={`${t.videoToGif[key]} ${i + 1}`}
                          onChange={(e) => change(segment.id, { [key]: Math.max(0, Number(e.target.value)) })}
                        />
                      ))}
                    </div>
                    <div className="sub-line">
                      {people.length > 0 && (
                        <select
                          value={segment.speaker ?? 0}
                          aria-label={s.speakerOf.replace('{n}', i + 1)}
                          style={{ borderLeftColor: people[segment.speaker]?.color }}
                          onChange={(e) => change(segment.id, { speaker: Number(e.target.value) })}
                        >
                          {people.map((person, p) => (
                            <option key={p} value={p}>
                              {person.name.trim() || s.speaker.replace('{n}', p + 1)}
                            </option>
                          ))}
                        </select>
                      )}
                      <textarea
                        rows={2}
                        value={segment.text}
                        aria-label={`${c.text} ${i + 1}`}
                        onFocus={() => {
                          videoRef.current.currentTime = segment.start + 0.01;
                        }}
                        onChange={(e) => change(segment.id, { text: e.target.value })}
                      />
                    </div>
                    <button type="button" className="icon-btn icon-btn--danger" aria-label={`${c.remove} ${i + 1}`} onClick={() => edited(segments.filter((item) => item.id !== segment.id))}>
                      <TbTrash aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={add}>
                  <TbPlus aria-hidden="true" /> {s.add}
                </button>
                <label className="social-btn">
                  <TbFileText aria-hidden="true" /> {s.import}
                  <input type="file" accept=".srt,.vtt" className="visually-hidden" onChange={importFile} />
                </label>
                <button type="button" className="social-btn" disabled={!segments.length} onClick={() => saveText(toSrt(lines), `${video.name}.srt`, 'application/x-subrip')}>
                  <TbDownload aria-hidden="true" /> SRT
                </button>
                <button type="button" className="social-btn" disabled={!segments.length} onClick={() => saveText(toVtt(lines), `${video.name}.vtt`, 'text/vtt')}>
                  <TbDownload aria-hidden="true" /> VTT
                </button>
              </div>
            </div>
          </div>

          <aside className="bgr-panel">
            {job && <AiJob job={job} onCancel={() => cancelJob.current?.()} />}
            <fieldset className="panel-group" disabled={Boolean(job)}>
              <legend>{s.create}</legend>
              <div className="field">
                <label htmlFor="as-model">{sp.model}</label>
                <select id="as-model" value={options.model} onChange={(e) => setOptions({ ...options, model: e.target.value })}>
                  {Object.entries(SPEECH_MODELS).map(([id, { mb }]) => (
                    <option key={id} value={id}>
                      {sp.models[id].name} ({mb} MB)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="as-language">{sp.subtitles.from}</label>
                <select id="as-language" value={options.language} onChange={(e) => setOptions({ ...options, language: e.target.value })}>
                  <option value="">{sp.autoDetect}</option>
                  {LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {new Intl.DisplayNames([locale], { type: 'language' }).of(code)}
                    </option>
                  ))}
                </select>
              </div>
              <label className="check-field">
                <input type="checkbox" checked={options.speakers} onChange={(e) => setOptions({ ...options, speakers: e.target.checked })} />
                {s.tellApart}
              </label>
              {options.speakers && (
                <div className="field">
                  <label htmlFor="as-count">{s.count}</label>
                  <select id="as-count" value={options.count} onChange={(e) => setOptions({ ...options, count: Number(e.target.value) })}>
                    <option value={0}>{sp.autoDetect}</option>
                    {Array.from({ length: MAX_SPEAKERS - 1 }, (_, i) => (
                      <option key={i} value={i + 2}>
                        {i + 2}
                      </option>
                    ))}
                  </select>
                  <small className="field-hint">{s.countHint.replace('{mb}', SPEAKERS_MB)}</small>
                </div>
              )}
              <button type="button" className="contact-btn" onClick={transcribe}>
                <TbTextCaption aria-hidden="true" /> {segments.length ? sp.again : s.run}
              </button>
            </fieldset>

            {people.length > 0 && (
              <fieldset className="panel-group" disabled={Boolean(job)}>
                <legend>{s.speakers}</legend>
                {people.map((person, i) => (
                  <div key={i} className="sub-person">
                    <div className="field">
                      <label htmlFor={`as-name-${i}`}>{s.name.replace('{n}', i + 1)}</label>
                      <input id={`as-name-${i}`} type="text" maxLength={40} value={person.name} onChange={(e) => changePerson(i, { name: e.target.value })} />
                    </div>
                    <HexColorField id={`as-person-${i}`} label={s.personColor.replace('{n}', i + 1)} value={person.color} onChange={(color) => changePerson(i, { color })} />
                  </div>
                ))}
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={showNames}
                    onChange={(e) => {
                      setShowNames(e.target.checked);
                      setResult(null);
                    }}
                  />
                  {s.showNames}
                </label>
              </fieldset>
            )}

            {segments.length > 0 && (
              <fieldset className="panel-group" disabled={Boolean(job)}>
                <legend>{s.translate}</legend>
                <div className="field">
                  <label htmlFor="as-target">{sp.subtitles.to}</label>
                  <select id="as-target" value={target} onChange={(e) => setTarget(e.target.value)}>
                    {TARGETS.map((code) => (
                      <option key={code} value={code}>
                        {new Intl.DisplayNames([locale], { type: 'language' }).of(code)}
                      </option>
                    ))}
                  </select>
                </div>
                {steps && <p className="field-hint">{sp.subtitles.size.replace('{mb}', routeSize(steps))}</p>}
                <button type="button" className="social-btn" onClick={translate} disabled={!steps}>
                  <TbLanguage aria-hidden="true" /> {sp.subtitles.run}
                </button>
              </fieldset>
            )}

            <fieldset className="panel-group" disabled={Boolean(job)}>
              <legend>{s.style}</legend>
              <div className="cc-buttons">
                {Object.keys(PRESETS).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`cc-btn${preset === key ? ' active' : ''}`}
                    aria-pressed={preset === key}
                    onClick={() => {
                      setStyle((current) => ({ ...PRESETS[key], position: current.position }));
                      setPreset(key);
                      setResult(null);
                    }}
                  >
                    {s.presets[key]}
                  </button>
                ))}
              </div>
              <div className="field">
                <label htmlFor="as-font">{c.font}</label>
                <select id="as-font" value={style.font} onChange={(e) => set('font')(e.target.value)}>
                  {Object.keys(FONTS).map((key) => (
                    <option key={key} value={key}>
                      {c.fonts[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="as-highlight">{s.highlight}</label>
                <select id="as-highlight" value={style.highlight} onChange={(e) => set('highlight')(e.target.value)}>
                  {HIGHLIGHTS.map((key) => (
                    <option key={key} value={key}>
                      {s.highlights[key]}
                    </option>
                  ))}
                </select>
              </div>
              <RangeField label={s.words} value={style.words} min={1} max={16} onChange={set('words')} />
              <RangeField label={c.size} value={style.size} min={2} max={20} step={0.5} unit="%" onChange={set('size')} />
              <RangeField label={s.position} value={style.position} min={5} max={95} unit="%" onChange={set('position')} />
              {!people.length && <HexColorField id="as-color" label={c.color} value={style.color} onChange={set('color')} />}
              {style.highlight !== 'none' && <HexColorField id="as-active" label={s.active} value={style.active} onChange={set('active')} />}
              <HexColorField id="as-outline" label={c.stroke} value={style.outlineColor} onChange={set('outlineColor')} />
              <RangeField label={c.strokeWidth} value={style.outline} min={0} max={30} unit="%" onChange={set('outline')} />
              <HexColorField id="as-box" label={s.box} value={style.boxColor} onChange={set('boxColor')} />
              <RangeField label={s.boxOpacity} value={style.box} min={0} max={100} unit="%" onChange={set('box')} />
              {['bold', 'upper'].map((key) => (
                <label key={key} className="check-field">
                  <input type="checkbox" checked={style[key]} onChange={(e) => set(key)(e.target.checked)} />
                  {c[key]}
                </label>
              ))}
            </fieldset>

            <fieldset className="panel-group" disabled={Boolean(job)}>
              <legend>{c.save}</legend>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={exportVideo} disabled={!segments.length}>
                  <TbMovie aria-hidden="true" /> {s.burn}
                </button>
                <button type="button" className="social-btn" onClick={() => setVideo(null)}>
                  {t.videoToGif.another}
                </button>
              </div>
              <p className="field-hint">{t.videoToGif.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="autoSubtitles" how={s.how} faq={s.faq} />
    </section>
  );
}
