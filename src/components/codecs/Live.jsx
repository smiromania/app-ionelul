import { useCallback, useEffect, useRef, useState } from 'react';
import { TbCamera, TbKeyframes, TbPlayerPlay, TbPlayerStop } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { NAMES, VIDEO } from '../../tools/codecs/config';
import { startLive } from '../../tools/codecs/live';
import RangeField from '../tool/RangeField';
import { Select } from './common';
import { num } from './format';

const HISTORY = 120;

function Spark({ values, label }) {
  const top = Math.max(100, ...values) * 1.1;
  const points = values.map((value, i) => `${((HISTORY - values.length + i) / (HISTORY - 1)) * 600},${100 - (value / top) * 96}`).join(' ');
  return (
    <figure className="codec-chart">
      <svg viewBox="0 0 600 102" role="img" aria-label={label} preserveAspectRatio="none">
        <polyline points={points} fill="none" stroke="#338ced" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  );
}

export default function Live() {
  const { locale, t } = useI18n();
  const s = t.codecLab.live;
  const c = t.codecLab.compare;
  const [settings, setSettings] = useState({ family: 'vp8', height: 360, fps: 30, kbps: 800, hardware: 'no-preference', layers: 'L1T1', loss: 0, repair: true });
  const [running, setRunning] = useState(false);
  const [stats, setStats] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);
  const latest = useRef(settings);
  const session = useRef(null);
  const input = useRef(null);
  const output = useRef(null);

  useEffect(() => {
    latest.current = settings;
  });
  const stop = useCallback(() => {
    session.current?.loop?.stop();
    session.current?.stream?.getTracks().forEach((track) => track.stop());
    session.current = null;
    setRunning(false);
  }, []);
  useEffect(() => stop, [stop]);

  const set = (key) => (value) => setSettings((old) => ({ ...old, [key]: value }));

  async function start(camera) {
    setError(null);
    setHistory([]);
    setStats(null);
    const mine = {};
    session.current = mine;
    setRunning(true);
    let video = null;
    if (camera) {
      try {
        mine.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (session.current !== mine) {
          mine.stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video = Object.assign(document.createElement('video'), { srcObject: mine.stream, muted: true, playsInline: true });
        await video.play();
        if (session.current !== mine) return;
      } catch (cameraError) {
        console.warn(cameraError);
        if (session.current === mine) {
          setError(s.denied);
          stop();
        }
        return;
      }
    }
    mine.loop = startLive({
      video,
      input: input.current,
      output: output.current,
      read: () => latest.current,
      onStats: (now) => {
        setStats(now);
        setHistory((old) => [...old, now.kbps].slice(-HISTORY));
      },
      onError: (liveError) => {
        console.warn(liveError);
        setError(liveError.code === 'unsupported' ? t.codecLab.unsupported : t.codecLab.runFailed);
        stop();
      },
    });
  }

  const shown = stats && {
    kbps: `${num(stats.kbps, locale, 0)} kb/s`,
    fps: num(stats.fps, locale, 0),
    encode: `${num(stats.encode, locale)} ms`,
    decode: `${num(stats.decode, locale)} ms`,
    keys: stats.keys,
    lost: stats.lost,
    skipped: stats.skipped,
  };
  return (
    <div className="bgr-workspace">
      <div className="pdf-main">
        <div className="codec-pair">
          <figure>
            <canvas ref={input} className="codec-frame" width={640} height={360} />
            <figcaption>{s.before}</figcaption>
          </figure>
          <figure>
            <canvas ref={output} className="codec-frame" width={640} height={360} data-testid="codec-live" />
            <figcaption>{running && stats?.broken ? s.frozen : s.after}</figcaption>
          </figure>
        </div>
        {error && (
          <p className="form-status form-status--error" role="alert">
            {error}
          </p>
        )}
        <div className="tool-actions">
          {running ? (
            <>
              <button type="button" className="contact-btn" onClick={stop}>
                <TbPlayerStop aria-hidden="true" /> {s.stop}
              </button>
              <button type="button" className="social-btn" onClick={() => session.current?.loop?.keyframe()}>
                <TbKeyframes aria-hidden="true" /> {s.keyframe}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="contact-btn" onClick={() => start(false)}>
                <TbPlayerPlay aria-hidden="true" /> {s.start}
              </button>
              <button type="button" className="social-btn" onClick={() => start(true)}>
                <TbCamera aria-hidden="true" /> {s.camera}
              </button>
            </>
          )}
        </div>
        {shown && (
          <div className="panel-group">
            <dl className="codec-tiles" data-testid="codec-stats">
              {Object.entries(shown).map(([key, value]) => (
                <div key={key}>
                  <dt>{s.stats[key]}</dt>
                  <dd data-stat={key}>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="field-hint">{s.chart}</p>
            <Spark values={history} label={s.chart} />
          </div>
        )}
      </div>
      <aside className="bgr-panel">
        <fieldset className="panel-group">
          <legend className="panel-group__title">{s.settings}</legend>
          <Select id="live-codec" label={t.codecLab.codec} value={settings.family} options={VIDEO.map((family) => [family, NAMES[family]])} onChange={set('family')} />
          <Select id="live-height" label={c.height} value={settings.height} options={[180, 360, 540, 720, 1080].map((size) => [size, `${size} px`])} onChange={(value) => set('height')(Number(value))} />
          <Select id="live-hardware" label={c.hardware} value={settings.hardware} options={[['no-preference', c.hardwareOptions.any], ['prefer-hardware', c.hardwareOptions.hw], ['prefer-software', c.hardwareOptions.sw]]} onChange={set('hardware')} />
          <RangeField label={c.mode} value={settings.kbps} min={100} max={6000} step={100} unit=" kb/s" onChange={set('kbps')} />
          <RangeField label={s.fps} value={settings.fps} min={5} max={60} step={5} onChange={set('fps')} />
          <Select id="live-layers" label={s.layers} value={settings.layers} options={[['L1T1', '1'], ['L1T2', '2'], ['L1T3', '3']]} onChange={set('layers')} />
          <RangeField label={s.loss} value={settings.loss} min={0} max={30} unit="%" onChange={set('loss')} />
          <label className="check-field">
            <input type="checkbox" checked={settings.repair} onChange={(e) => set('repair')(e.target.checked)} />
            {s.repair}
          </label>
          <p className="field-hint">{s.hint}</p>
        </fieldset>
      </aside>
    </div>
  );
}
