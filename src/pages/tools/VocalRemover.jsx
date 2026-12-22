import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbFileMusic, TbFileZip, TbHeadphones, TbPlayerPause, TbPlayerPlay, TbVolume, TbVolumeOff, TbWand } from 'react-icons/tb';
import AiJob from '../../components/tool/AiJob';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { isLowMemoryDevice } from '../../tools/device';
import { saveBlob } from '../../tools/files';
import { clock } from '../../tools/speech/subtitles';
import { decodeStereo, encodeAudio, mixStems, peaks, zipBlobs } from '../../tools/stems/audio';
import { RATE, STEMS } from '../../tools/stems/model';

const TOOL = tools.find((tool) => tool.id === 'vocal-remover');
const ACCEPT = 'audio/*,video/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.webm,.mp4,.mov';
/** Four stereo stems take about 1.4 MB of memory a second. */
const MAX_SECONDS = 480;
const COLORS = { drums: '#ffb454', bass: '#c792ea', other: '#5ccfff', vocals: '#72c506' };
/** Shown with the voice first; volumes in STEMS order. */
const ORDER = ['vocals', 'drums', 'bass', 'other'];
const PRESETS = { all: [100, 100, 100, 100], karaoke: [100, 100, 100, 0], acapella: [0, 0, 0, 100], drumless: [0, 100, 100, 100], bassless: [100, 0, 100, 100], practice: [100, 100, 100, 25] };

function Waveform({ samples, color, position }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const bars = peaks(samples, 240);
    canvas.width = 960;
    canvas.height = 80;
    ctx.fillStyle = color;
    bars.forEach((value, i) => {
      const h = Math.max(2, value * 76);
      ctx.fillRect(i * 4, 40 - h / 2, 3, h);
    });
  }, [samples, color]);
  return (
    <div className="stem-wave" aria-hidden="true">
      <canvas ref={ref} />
      <span style={{ left: `${position * 100}%` }} />
    </div>
  );
}

export default function VocalRemover() {
  const { locale, t } = useI18n();
  const s = t.vocalRemover;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [song, setSong] = useState(null); // { name, left, right, duration }
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [job, setJob] = useState(null);
  const [stems, setStems] = useState(null); // [{ left, right }] in STEMS order
  const [volumes, setVolumes] = useState(PRESETS.karaoke);
  const [muted, setMuted] = useState([]);
  const [solo, setSolo] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [format, setFormat] = useState('mp3');
  const [saving, setSaving] = useState(false);

  const separator = useRef(null);
  const player = useRef(null); // { context, sources, gains, startedAt }

  const gains = STEMS.map((id, i) => (solo ? Number(solo === id) : muted.includes(id) ? 0 : volumes[i] / 100));
  const duration = stems ? stems[0].left.length / RATE : 0;

  function stopPlayer() {
    const current = player.current;
    player.current = null;
    if (current) {
      for (const source of current.sources) source.stop();
      current.context.close();
    }
  }

  useEffect(
    () => () => {
      separator.current?.terminate();
      stopPlayer();
    },
    [],
  );

  // Volume changes reach a playing song at once.
  useEffect(() => {
    player.current?.gains.forEach((node, i) => node.gain.setTargetAtTime(gains[i], player.current.context.currentTime, 0.02));
  });

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      const current = player.current;
      if (!current) return;
      const at = current.context.currentTime - current.startedAt;
      if (at >= duration) {
        stopPlayer();
        setPlaying(false);
        setPosition(0);
      } else setPosition(at);
    }, 100);
    return () => clearInterval(timer);
  }, [playing, duration]);

  function play(from = position) {
    stopPlayer();
    const context = new AudioContext();
    const nodes = stems.map((stem, i) => {
      const buffer = context.createBuffer(2, stem.left.length, RATE);
      buffer.copyToChannel(stem.left, 0);
      buffer.copyToChannel(stem.right, 1);
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = gains[i];
      source.connect(gain).connect(context.destination);
      return { source, gain };
    });
    const when = context.currentTime + 0.05;
    for (const { source } of nodes) source.start(when, from);
    player.current = { context, sources: nodes.map((node) => node.source), gains: nodes.map((node) => node.gain), startedAt: when - from };
    setPlaying(true);
  }

  function pause() {
    stopPlayer();
    setPlaying(false);
  }

  function seek(at) {
    setPosition(at);
    if (playing) play(at);
  }

  async function load([file]) {
    setError(null);
    setLoading(true);
    pause();
    try {
      const audio = await decodeStereo(file, RATE);
      setSong({ name: file.name.replace(/\.[^.]+$/, ''), ...audio });
      setRange({ start: 0, end: Math.min(MAX_SECONDS, audio.duration) });
      setStems(null);
      setPosition(0);
    } catch (loadError) {
      console.error(loadError);
      setError(t.speech.errors.decode);
    } finally {
      setLoading(false);
    }
  }

  async function separate() {
    pause();
    setError(null);
    setStems(null);
    setPosition(0);
    setJob({ stage: 'starting' });
    try {
      const { createSeparator } = await import('../../tools/stems/client');
      separator.current ??= createSeparator((event) => {
        if (event.type === 'download') setJob(event.loaded < event.total ? { stage: 'download', loaded: event.loaded, total: event.total } : { stage: 'starting' });
        else setJob({ stage: 'working', share: event.done / event.total });
      });
      const [from, to] = [range.start, range.end].map((value) => Math.floor(value * RATE));
      const result = await separator.current.separate(song.left.subarray(from, to), song.right.subarray(from, to));
      setStems(result.stems);
      setVolumes(PRESETS.karaoke);
      setMuted([]);
      setSolo(null);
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
    separator.current?.terminate();
    separator.current = null;
  }

  async function save(make) {
    setSaving(true);
    setError(null);
    try {
      const [blob, name] = await make();
      saveBlob(blob, `${song.name}-${name}`);
    } catch (saveError) {
      console.error(saveError);
      setError(t.aiJob.error);
    } finally {
      setSaving(false);
    }
  }
  const encode = ({ left, right }) => encodeAudio([left, right], RATE, format);
  const instrumental = () => mixStems(stems, PRESETS.karaoke.map((value) => value / 100));

  const preset = !solo && !muted.length && Object.keys(PRESETS).find((key) => PRESETS[key].every((value, i) => value === volumes[i]));

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <FileDrop
            onFiles={load}
            accept={ACCEPT}
            icon={TbFileMusic}
            title={t.speech.drop.title}
            hint={t.speech.drop.hint}
            formats={t.speech.drop.formats}
            busyLabel={loading ? t.speech.decoding : job ? t.aiJob.starting : undefined}
            error={error ?? undefined}
          />

          {stems && (
            <div className="stem-mixer" role="group" aria-label={s.mixer}>
              <div className="stem-transport">
                <button type="button" className="contact-btn" onClick={() => (playing ? pause() : play())}>
                  {playing ? <TbPlayerPause aria-hidden="true" /> : <TbPlayerPlay aria-hidden="true" />} {playing ? s.pause : s.play}
                </button>
                <input type="range" min={0} max={duration} step={0.1} value={position} aria-label={s.position} onChange={(e) => seek(Number(e.target.value))} />
                <span className="stt-stamp">
                  {clock(position)} / {clock(duration)}
                </span>
              </div>
              {ORDER.map((id) => {
                const i = STEMS.indexOf(id);
                const off = muted.includes(id);
                return (
                  <div key={id} className={`stem-row${gains[i] ? '' : ' stem-row--off'}`}>
                    <div className="stem-row__head">
                      <strong>{s.stems[id]}</strong>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-pressed={off}
                        title={s.mute.replace('{stem}', s.stems[id])}
                        aria-label={s.mute.replace('{stem}', s.stems[id])}
                        onClick={() => setMuted((list) => (off ? list.filter((item) => item !== id) : [...list, id]))}
                      >
                        {off ? <TbVolumeOff aria-hidden="true" /> : <TbVolume aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        className={`icon-btn${solo === id ? ' icon-btn--on' : ''}`}
                        aria-pressed={solo === id}
                        title={s.solo.replace('{stem}', s.stems[id])}
                        aria-label={s.solo.replace('{stem}', s.stems[id])}
                        onClick={() => setSolo(solo === id ? null : id)}
                      >
                        <TbHeadphones aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={saving}
                        title={s.saveStem.replace('{stem}', s.stems[id])}
                        aria-label={s.saveStem.replace('{stem}', s.stems[id])}
                        onClick={() => save(async () => [await encode(stems[i]), `${id}.${format}`])}
                      >
                        <TbDownload aria-hidden="true" />
                      </button>
                    </div>
                    <Waveform samples={stems[i].left} color={COLORS[id]} position={position / duration} />
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={volumes[i]}
                      aria-label={s.volume.replace('{stem}', s.stems[id])}
                      onChange={(e) => setVolumes((list) => list.map((value, k) => (k === i ? Number(e.target.value) : value)))}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group" disabled={!song}>
            <legend>{s.separate}</legend>
            {song ? (
              <>
                <p className="field-hint">
                  <strong>{song.name}</strong> · {clock(song.duration)}
                </p>
                <RangeField label={s.from} value={range.start} min={0} max={Math.floor(song.duration)} unit=" s" onChange={(start) => setRange((r) => ({ start: Math.min(start, song.duration - 1), end: Math.min(song.duration, Math.max(r.end, start + 1), start + MAX_SECONDS) }))} />
                <RangeField label={s.to} value={Math.round(range.end)} min={0} max={Math.ceil(song.duration)} unit=" s" onChange={(end) => setRange((r) => ({ start: Math.max(0, Math.min(r.start, end - 1), end - MAX_SECONDS), end: Math.min(song.duration, Math.max(1, end)) }))} />
                {song.duration > MAX_SECONDS && <p className="field-hint">{s.maxHint}</p>}
              </>
            ) : (
              <p className="field-hint">{s.sizeHint}</p>
            )}
            {isLowMemoryDevice() && <p className="field-hint">{t.aiJob.lowMemory}</p>}
            {job ? (
              <AiJob job={job} onCancel={cancel} />
            ) : (
              <button type="button" className="contact-btn" onClick={separate} disabled={!song}>
                <TbWand aria-hidden="true" /> {stems ? s.again : s.run}
              </button>
            )}
          </fieldset>

          {stems && (
            <>
              <fieldset className="panel-group">
                <legend>{s.presets}</legend>
                <div className="cc-buttons">
                  {Object.keys(PRESETS).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`cc-btn${preset === key ? ' active' : ''}`}
                      aria-pressed={preset === key}
                      onClick={() => {
                        setVolumes(PRESETS[key]);
                        setMuted([]);
                        setSolo(null);
                      }}
                    >
                      {s.presetNames[key]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="panel-group">
                <legend>{s.save}</legend>
                <div className="field">
                  <label htmlFor="vr-format">{t.imageTools.format}</label>
                  <select id="vr-format" value={format} onChange={(e) => setFormat(e.target.value)}>
                    <option value="mp3">MP3</option>
                    <option value="wav">WAV</option>
                  </select>
                </div>
                <div className="tool-actions">
                  <button type="button" className="contact-btn" disabled={saving} onClick={() => save(async () => [await encode(instrumental()), `instrumental.${format}`])}>
                    <TbDownload aria-hidden="true" /> {s.saveInstrumental}
                  </button>
                  <button type="button" className="social-btn" disabled={saving} onClick={() => save(async () => [await encode(stems[3]), `vocals.${format}`])}>
                    <TbDownload aria-hidden="true" /> {s.saveVocals}
                  </button>
                  <button type="button" className="social-btn" disabled={saving || gains.every((gain) => !gain)} onClick={() => save(async () => [await encode(mixStems(stems, gains)), `mix.${format}`])}>
                    <TbDownload aria-hidden="true" /> {s.saveMix}
                  </button>
                  <button
                    type="button"
                    className="social-btn"
                    disabled={saving}
                    onClick={() =>
                      save(async () => {
                        const files = [];
                        for (const [i, id] of STEMS.entries()) files.push([`${song.name}-${id}.${format}`, await encode(stems[i])]);
                        files.push([`${song.name}-instrumental.${format}`, await encode(instrumental())]);
                        return [await zipBlobs(files), 'stems.zip'];
                      })
                    }
                  >
                    <TbFileZip aria-hidden="true" /> {s.saveAll}
                  </button>
                </div>
              </fieldset>
            </>
          )}
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="demucs" how={s.how} faq={s.faq} />
    </section>
  );
}
