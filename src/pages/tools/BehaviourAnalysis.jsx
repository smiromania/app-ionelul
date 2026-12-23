import { useEffect, useRef, useState } from 'react';
import { TbAlertTriangle, TbCamera, TbCircleCheck, TbDownload, TbPlayerPlay, TbPlayerStop, TbVideo, TbX } from 'react-icons/tb';
import JobPip from '../../components/tool/JobPip';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/image/codecs';
import { EMA_ALPHA, nextStatus, summarize } from '../../tools/behaviour/verdict';

const TOOL = tools.find((tool) => tool.id === 'behaviour-analysis');

const load = () => import('../../tools/behaviour/analyze');
/** Anything ffmpeg reads: what the browser can't decode is converted first. */
const ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.3gp,.wmv,.flv,.mpg,.mpeg,.ts,.mts,.ogv';
/** Camera frames are scored at about 15 per second: every second frame of the 30 fps training videos. */
const LIVE_INTERVAL = 1000 / 15;
const LIVE_WINDOW = 30;

/** "Runs on" line: which device each model ended up on. */
const engineLine = (s, engines) => s.engine.replace('{face}', s.engineNames[engines.face] ?? '–').replace('{model}', s.engineNames[engines.model] ?? '–');

const pct = (value) => `${Math.round(value * 100)}%`;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Score over time with the threshold; hover shows the value, click seeks. */
function ProbChart({ points, threshold, from, to, label, onSeek, s }) {
  const [hover, setHover] = useState(null);
  const W = 640;
  const H = 200;
  const pad = { l: 40, r: 10, t: 10, b: 26 };
  const span = Math.max(to - from, 1e-6);
  const x = (sec) => pad.l + ((sec - from) / span) * (W - pad.l - pad.r);
  const y = (prob) => pad.t + (1 - prob) * (H - pad.t - pad.b);

  // A gap of over a second means no face was seen: the line breaks there.
  let d = '';
  points.forEach((p, i) => {
    const jump = i === 0 || p.sec - points[i - 1].sec > 1;
    d += `${jump ? 'M' : 'L'}${x(p.sec).toFixed(1)},${y(p.prob).toFixed(1)}`;
  });

  const ticks = [];
  const step = span > 600 ? 120 : span > 240 ? 60 : span > 60 ? 15 : span > 20 ? 5 : 2;
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) ticks.push(t);

  function pick(event) {
    if (!points.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const sec = from + (((event.clientX - rect.left) / rect.width) * W - pad.l) / (W - pad.l - pad.r) * span;
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].sec < sec) lo = mid + 1;
      else hi = mid;
    }
    const near = lo > 0 && sec - points[lo - 1].sec < points[lo].sec - sec ? points[lo - 1] : points[lo];
    setHover(near);
    return near;
  }

  return (
    <div className="ba-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        onPointerMove={pick}
        onPointerLeave={() => setHover(null)}
        onClick={(event) => {
          const near = pick(event);
          if (near && onSeek) onSeek(near.sec);
        }}
        className={onSeek ? 'ba-chart__svg ba-chart__svg--seek' : 'ba-chart__svg'}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="ba-chart__grid" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="ba-chart__tick">
              {pct(v)}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 8} textAnchor="middle" className="ba-chart__tick">
            {clock(t)}
          </text>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={y(threshold)} y2={y(threshold)} className="ba-chart__threshold" />
        <text x={W - pad.r} y={y(threshold) - 5} textAnchor="end" className="ba-chart__tick">
          {s.thresholdShort}
        </text>
        <path d={d} className="ba-chart__line" />
        {hover && (
          <g>
            <line x1={x(hover.sec)} x2={x(hover.sec)} y1={pad.t} y2={H - pad.b} className="ba-chart__cursor" />
            <circle cx={x(hover.sec)} cy={y(hover.prob)} r="5" className="ba-chart__dot" />
          </g>
        )}
      </svg>
      {hover && (
        <div className="ba-chart__tip" style={{ left: `${(x(hover.sec) / W) * 100}%` }}>
          <strong>{pct(hover.prob)}</strong> · {clock(hover.sec)}
        </div>
      )}
    </div>
  );
}

function Verdict({ summary, s }) {
  const Icon = summary.atypical ? TbAlertTriangle : TbCircleCheck;
  return (
    <div className={`ba-verdict ${summary.atypical ? 'ba-verdict--atypical' : ''}`} role="status">
      <Icon aria-hidden="true" />
      <div>
        <strong>{summary.atypical ? s.verdict.atypical : s.verdict.typical}</strong>
        <span>{summary.atypical ? s.verdict.atypicalHint : s.verdict.typicalHint}</span>
      </div>
    </div>
  );
}

function VideoMode({ s }) {
  const [video, setVideo] = useState(null); // { file, url }
  const [progress, setProgress] = useState(null); // { done, total } while running
  const [analysis, setAnalysis] = useState(null);
  const [threshold, setThreshold] = useState(50);
  const [error, setError] = useState(null);
  const playerRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function run(file) {
    setError(null);
    setAnalysis(null);
    setProgress({ done: 0, total: 1, loading: true });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { analyzeVideo } = await load();
      const options = { signal: controller.signal, onProgress: (p) => setProgress(p) };
      let result;
      try {
        result = await analyzeVideo(file, options);
      } catch (readError) {
        if (readError.code !== 'unreadable') throw readError;
        // A codec the browser lacks (e.g. OpenCV's mp4v): convert it locally, then analyse that.
        setProgress({ stage: 'download', done: 0, total: 1 });
        const { transcode } = await import('../../tools/behaviour/transcode');
        const converted = await transcode(file, { signal: controller.signal, onProgress: (stage, share) => setProgress({ stage, done: share, total: 1 }) });
        setVideo({ file, url: URL.createObjectURL(converted) });
        result = await analyzeVideo(converted, options);
      }
      if (!result.points.length) setError(s.noFace);
      else setAnalysis(result);
    } catch (runError) {
      if (runError.name !== 'AbortError') {
        console.error(runError);
        setError(runError.code === 'unreadable' ? s.unreadable : s.error);
      }
    } finally {
      setProgress(null);
      abortRef.current = null;
    }
  }

  function open([file]) {
    if (!file) return;
    setVideo({ file, url: URL.createObjectURL(file) });
    run(file);
  }

  function reset() {
    abortRef.current?.abort();
    setVideo(null);
    setAnalysis(null);
    setError(null);
  }

  if (!video) {
    return <FileDrop onFiles={open} accept={ACCEPT} title={s.drop} hint={s.dropHint} formats={s.formats} icon={TbVideo} error={error ?? undefined} />;
  }

  const summary = analysis && summarize(analysis, threshold / 100);
  const progressText =
    progress &&
    (progress.loading
      ? s.loading
      : (progress.stage === 'download' ? s.downloadingConverter : progress.stage === 'convert' ? s.converting : s.progress)
          .replace('{pct}', Math.round((progress.done / progress.total) * 100))
          .replace('{n}', progress.points));

  function exportCsv() {
    const rows = ['second,probability', ...analysis.points.map((p) => `${p.sec.toFixed(3)},${p.prob.toFixed(4)}`)];
    saveBlob(new Blob([rows.join('\n')], { type: 'text/csv' }), `${video.file.name.replace(/\.[^.]+$/, '')}-behaviour.csv`);
  }

  return (
    <div className="bgr-workspace">
      <div className="pdf-main">
        <video ref={playerRef} src={video.url} controls playsInline muted className="sr-video" />
        {progress && (
          <div className="ba-progress">
            <progress max={progress.total} value={progress.done} aria-label={s.analyzing} />
            <span>{progressText}</span>
            <div className="tool-actions">
              <JobPip value={progress.done / progress.total} text={progressText} />
            </div>
          </div>
        )}
        {analysis && (
          <ProbChart
            points={analysis.points}
            threshold={threshold / 100}
            from={0}
            to={Math.max(analysis.duration, analysis.points[analysis.points.length - 1].sec)}
            label={s.chartLabel}
            onSeek={(sec) => {
              playerRef.current.currentTime = sec;
            }}
            s={s}
          />
        )}
        {analysis && <p className="field-hint">{s.chartHint}</p>}
      </div>

      <aside className="bgr-panel">
        <fieldset className="panel-group">
          <legend>{s.result}</legend>
          {progress && (
            <button type="button" className="social-btn" onClick={() => abortRef.current?.abort()}>
              <TbX aria-hidden="true" /> {s.cancel}
            </button>
          )}
          {error && (
            <p className="form-status form-status--error" role="alert">
              {error}
            </p>
          )}
          {summary && (
            <>
              <Verdict summary={summary} s={s} />
              <dl className="wc-stats ba-stats">
                <div>
                  <dt>{s.stats.mean}</dt>
                  <dd>{pct(summary.mean)}</dd>
                </div>
                <div>
                  <dt>{s.stats.max}</dt>
                  <dd>{pct(summary.max)}</dd>
                </div>
                <div>
                  <dt>{s.stats.atypicalTime}</dt>
                  <dd>{Math.round(summary.pctAtypical)}%</dd>
                </div>
                <div>
                  <dt>{s.stats.spikes}</dt>
                  <dd>{Math.round(summary.spikePct)}%</dd>
                </div>
                <div>
                  <dt>{s.stats.sequences}</dt>
                  <dd>{summary.count}</dd>
                </div>
                <div>
                  <dt>{s.stats.length}</dt>
                  <dd>{clock(analysis.duration)}</dd>
                </div>
              </dl>
              <RangeField label={s.threshold} value={threshold} min={5} max={95} unit="%" onChange={setThreshold} />
              <p className="field-hint">{s.rules}</p>
              <p className="field-hint" data-testid="ba-engine">{engineLine(s, analysis.engines)}</p>
              <button type="button" className="social-btn" onClick={exportCsv}>
                <TbDownload aria-hidden="true" /> {s.csv}
              </button>
            </>
          )}
          <button type="button" className="text-btn" onClick={reset}>
            {s.another}
          </button>
        </fieldset>
      </aside>
    </div>
  );
}

function CameraMode({ s }) {
  const [on, setOn] = useState(false);
  useJobActivity(on);
  const [threshold, setThreshold] = useState(50);
  const [showMesh, setShowMesh] = useState(true);
  const [live, setLive] = useState(null); // { status, ema, history, pctInattentive, episode, peak, fps }
  const [error, setError] = useState(null);
  const videoRef = useRef(null);
  const overlayRef = useRef(null);
  const optionsRef = useRef({ threshold: 0.5, showMesh: true });
  useEffect(() => {
    optionsRef.current = { threshold: threshold / 100, showMesh };
  }, [threshold, showMesh]);

  useEffect(() => {
    if (!on) return undefined;
    let stopped = false;
    let timer = 0;
    let stream = null;
    const video = videoRef.current;
    const frame = document.createElement('canvas');
    const state = { status: 'starting', ema: null, history: [], t0: 0, episodeStatus: null, episodeStart: 0, last: 0, fps: null };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' });
      const [{ createScorer, engines }, media] = await Promise.all([
        load(),
        navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } }),
      ]);
      stream = media;
      if (stopped) return;
      video.srcObject = stream;
      await video.play();
      const scorer = await createScorer();
      if (stopped) return;
      state.t0 = performance.now();
      state.engines = engines;

      async function tick() {
        if (stopped) return;
        const started = performance.now();
        if (video.readyState >= 2 && video.videoWidth) {
          frame.width = video.videoWidth;
          frame.height = video.videoHeight;
          frame.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0);
          const result = await scorer.score(frame);
          if (stopped) return;
          const t = (started - state.t0) / 1000;
          const { threshold: limit, showMesh: mesh } = optionsRef.current;
          if (!result) state.status = 'noFace';
          else {
            if (result.prob != null) state.ema = state.ema == null ? result.prob : EMA_ALPHA * result.prob + (1 - EMA_ALPHA) * state.ema;
            state.status = state.ema == null ? 'starting' : nextStatus(state.status, state.ema, limit);
          }
          state.history.push({ sec: t, prob: state.ema ?? 0, inattentive: state.status === 'inattentive', face: Boolean(result) });
          while (state.history.length && t - state.history[0].sec > LIVE_WINDOW) state.history.shift();
          if (state.status !== state.episodeStatus) {
            state.episodeStatus = state.status;
            state.episodeStart = t;
          }
          const dt = (started - state.last) / 1000;
          state.last = started;
          if (dt > 0 && dt < 2) state.fps = state.fps == null ? 1 / dt : 0.9 * state.fps + 0.1 / dt;
          const withFace = state.history.filter((h) => h.face);
          setLive({
            status: state.status,
            ema: state.ema,
            t,
            history: withFace.map(({ sec, prob }) => ({ sec, prob })),
            pctInattentive: (state.history.filter((h) => h.inattentive).length / state.history.length) * 100,
            episode: t - state.episodeStart,
            peak: withFace.length ? Math.max(...withFace.map((h) => h.prob)) : 0,
            fps: state.fps,
            engines: { ...state.engines },
          });
          drawOverlay(result, mesh, frame.width, frame.height);
        }
        timer = setTimeout(tick, Math.max(0, LIVE_INTERVAL - (performance.now() - started)));
      }
      tick();
    }

    function drawOverlay(result, mesh, width, height) {
      const canvas = overlayRef.current;
      if (!canvas) return;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, width, height);
      if (!result) return;
      ctx.strokeStyle = '#5ccfff';
      ctx.fillStyle = '#5ccfff';
      ctx.lineWidth = 2;
      ctx.strokeRect(result.box.x, result.box.y, result.box.w, result.box.h);
      if (!mesh) return;
      for (const p of result.points) ctx.fillRect(p.x * width - 1, p.y * height - 1, 2, 2);
    }

    start().catch((startError) => {
      if (stopped) return;
      console.error(startError);
      setError(
        startError.name === 'NotAllowedError' || startError.name === 'SecurityError'
          ? s.camera.denied
          : startError.name === 'NotFoundError' || startError.name === 'OverconstrainedError'
            ? s.camera.notFound
            : startError.name === 'NotSupportedError'
              ? s.camera.unsupported
              : s.camera.failed,
      );
      setOn(false);
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [on, s]);

  return (
    <div className="bgr-workspace">
      <div className="pdf-main">
        <div className={`ba-camera ${on ? '' : 'ba-camera--off'}`}>
          <video ref={videoRef} playsInline muted aria-label={s.camera.preview} />
          <canvas ref={overlayRef} aria-hidden="true" />
          {on && (
            <span className={`ba-badge ba-badge--${live?.status ?? 'starting'}`} role="status" data-testid="ba-live-status">
              {s.live.status[live?.status ?? 'starting']}
            </span>
          )}
          {!on && <p className="ba-camera__hint">{s.camera.hint}</p>}
        </div>
        {on && live?.history.length > 1 && (
          <ProbChart points={live.history} threshold={threshold / 100} from={Math.max(0, live.t - LIVE_WINDOW)} to={Math.max(live.t, LIVE_WINDOW)} label={s.live.chartLabel} s={s} />
        )}
      </div>

      <aside className="bgr-panel">
        <fieldset className="panel-group">
          <legend>{s.live.heading}</legend>
          <div className="tool-actions">
            <button
              type="button"
              className="contact-btn"
              onClick={() => {
                setError(null);
                setLive(null);
                setOn(!on);
              }}
            >
              {on ? <TbPlayerStop aria-hidden="true" /> : <TbPlayerPlay aria-hidden="true" />} {on ? s.camera.stop : s.camera.start}
            </button>
          </div>
          {error && (
            <p className="form-status form-status--error" role="alert">
              {error}
            </p>
          )}
          {on && live && (
            <dl className="wc-stats ba-stats">
              <div>
                <dt>{s.live.score}</dt>
                <dd>{live.ema == null ? '–' : pct(live.ema)}</dd>
              </div>
              <div>
                <dt>{s.live.inattentive}</dt>
                <dd>{Math.round(live.pctInattentive)}%</dd>
              </div>
              <div>
                <dt>{s.live.peak}</dt>
                <dd>{pct(live.peak)}</dd>
              </div>
              <div>
                <dt>{s.live.episode}</dt>
                <dd>{clock(live.episode)}</dd>
              </div>
              <div>
                <dt>{s.live.fps}</dt>
                <dd>{live.fps ? live.fps.toFixed(0) : '–'}</dd>
              </div>
            </dl>
          )}
          <RangeField label={s.threshold} value={threshold} min={5} max={95} unit="%" onChange={setThreshold} />
          <label className="check-field">
            <input type="checkbox" checked={showMesh} onChange={(event) => setShowMesh(event.target.checked)} /> {s.live.mesh}
          </label>
          {on && live && (
            <p className="field-hint" data-testid="ba-engine">
              {engineLine(s, live.engines)}
            </p>
          )}
          <p className="field-hint">{s.live.hint}</p>
        </fieldset>
      </aside>
    </div>
  );
}

export default function BehaviourAnalysis() {
  const { locale, t } = useI18n();
  const s = t.behaviourAnalysis;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });
  const [mode, setMode] = useState('video');

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />
      <div className="ba-disclaimer">
        <TbAlertTriangle aria-hidden="true" />
        <div>
          <p>{s.disclaimer}</p>
          <p>{s.recording}</p>
        </div>
      </div>

      <div className="segmented scan-modes" role="tablist" aria-label={s.modeLabel}>
        {[
          ['video', TbVideo, s.modes.video],
          ['camera', TbCamera, s.modes.camera],
        ].map(([id, Icon, label]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>
            <Icon aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {mode === 'video' ? <VideoMode s={s} /> : <CameraMode s={s} />}

      <ToolFooter tool={TOOL} credits="behaviour" how={s.how} faq={s.faq} />
    </section>
  );
}
