import { useEffect, useRef, useState } from 'react';
import { TbChevronLeft, TbChevronRight, TbKeyframes, TbMovie, TbPhotoDown, TbTable } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { describeFrame, drawPlane, framesCsv, openFile, summarize } from '../../tools/codecs/file';
import { saveBlob } from '../../tools/files';
import FileDrop from '../tool/FileDrop';
import { Choice } from './common';
import { kb, num, saveText } from './format';

const HEIGHT = 160;
const KEY = '#e76624';
const DELTA = '#338ced';

/** One bar per frame, or per pixel column where there are more frames than room. */
function FrameChart({ items, index, onPick, label, format }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState(null);
  const value = (item) => item.bytes ?? item.duration;
  const highest = Math.max(...items.map(value)) || 1;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current.parentElement);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!width) return;
    const canvas = ref.current;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = HEIGHT * ratio;
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    const slot = width / items.length;
    const step = Math.max(1, Math.ceil(items.length / width));
    for (let i = 0; i < items.length; i += step) {
      const group = items.slice(i, i + step);
      const top = group.reduce((best, item) => (value(item) > value(best) ? item : best));
      const h = Math.max(1, (value(top) / highest) * (HEIGHT - 6));
      ctx.fillStyle = top.key && top.bytes != null ? KEY : DELTA;
      ctx.fillRect(i * slot, HEIGHT - h, Math.max(1, slot * step - (slot > 4 ? 2 : 0)), h);
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.min(width - 2, (index + 0.5) * slot - 1), 0, 2, HEIGHT);
  }, [items, width, index, highest]);

  const at = (event) => {
    const box = ref.current.getBoundingClientRect();
    return Math.min(items.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * items.length)));
  };
  return (
    <div className="codec-bars">
      <canvas ref={ref} role="img" aria-label={label} style={{ height: HEIGHT }} onClick={(e) => onPick(at(e))} onPointerMove={(e) => setHover(at(e))} onPointerLeave={() => setHover(null)} />
      {hover != null && items[hover] && (
        <span className="codec-tip" style={{ left: `${Math.min(80, (hover / items.length) * 100)}%` }}>
          {format(items[hover])}
        </span>
      )}
    </div>
  );
}

export default function Inspect() {
  const { locale, t } = useI18n();
  const s = t.codecLab.inspect;
  const [media, setMedia] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [index, setIndex] = useState(0);
  const [plane, setPlane] = useState('picture');
  const [info, setInfo] = useState(null);
  const [speeds, setSpeeds] = useState(null); // 'busy' or the measured speeds
  const canvas = useRef(null);

  useEffect(() => () => media?.close(), [media]);

  async function load([file]) {
    setLoading(true);
    setError(null);
    try {
      const opened = await openFile(file);
      setIndex(0);
      setInfo(null);
      setSpeeds(null);
      setMedia(opened);
    } catch (openError) {
      console.warn(openError);
      setError(t.codecLab.failed);
    } finally {
      setLoading(false);
    }
  }

  const decodable = media && media.supported !== false;
  // Only the latest request is drawn when frames are skipped through quickly.
  useEffect(() => {
    if (!decodable) return undefined;
    let gone = false;
    const timer = setTimeout(async () => {
      try {
        const frame = await media.frame(index);
        if (!gone) {
          await drawPlane(canvas.current, frame, plane);
          setInfo(describeFrame(frame));
          setError(null);
        }
        frame.close();
      } catch (frameError) {
        console.warn(frameError);
        if (!gone) setError(t.codecLab.failed);
      }
    }, 40);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [media, decodable, index, plane, t]);

  if (!media)
    return <FileDrop onFiles={load} accept="video/*,.mkv,.mov,.avi,image/gif,image/webp,image/avif,image/png" icon={TbMovie} title={s.drop} hint={t.speech.drop.hint} formats={s.formats} busyLabel={loading ? s.reading : undefined} error={error ?? undefined} />;

  const { items } = media;
  const item = items[index];
  const total = summarize(media);
  const picture = media.kind === 'picture';
  const base = media.name.replace(/\.[^.]+$/, '');
  const nextKey = items.findIndex((other, i) => i > index && other.key);
  const facts = [
    [t.codecLab.codec, media.codec],
    !picture && [s.container, media.container.split(';')[0]],
    [s.size, `${media.width} × ${media.height}`],
    [s.length, `${num(media.duration, locale, 2)} s`],
    [s.frames, `${total.frames.toLocaleString(locale)} (${num(total.fps, locale, 2)}/s)`],
    !picture && [s.keys, total.keys.toLocaleString(locale)],
    !picture && [s.gop, num(total.gop, locale)],
    !picture && [s.bitrate, `${num(total.kbps, locale, 0)} kb/s`],
    total.peakKbps && [s.peak, `${num(total.peakKbps, locale, 0)} kb/s`],
    !picture && [s.keySize, total.keyBytes == null ? '–' : kb(total.keyBytes, locale)],
    !picture && [s.deltaSize, total.deltaBytes == null ? '–' : kb(total.deltaBytes, locale)],
    !picture && [s.reordered, total.reordered ? t.codecLab.yes : t.codecLab.no],
  ].filter(Boolean);
  const speed = (value) => (value ? s.speed.replace('{fps}', num(value.fps, locale, 0)).replace('{times}', num(value.fps / total.fps, locale)) : t.codecLab.unsupported);

  return (
    <div className="bgr-workspace">
      <div className="pdf-main">
        {decodable ? <canvas ref={canvas} className="codec-frame" role="img" aria-label={s.frameOf.replace('{n}', index + 1).replace('{total}', items.length)} /> : <p className="form-status form-status--error">{s.noDecode}</p>}
        <div className="codec-steps">
          <button type="button" className="icon-btn" aria-label={s.previous} disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <TbChevronLeft aria-hidden="true" />
          </button>
          <input type="range" min={0} max={items.length - 1} value={index} aria-label={s.frame} onChange={(e) => setIndex(Number(e.target.value))} />
          <button type="button" className="icon-btn" aria-label={s.next} disabled={index === items.length - 1} onClick={() => setIndex(index + 1)}>
            <TbChevronRight aria-hidden="true" />
          </button>
          {!picture && (
            <button type="button" className="icon-btn" aria-label={s.nextKey} title={s.nextKey} disabled={nextKey < 0} onClick={() => setIndex(nextKey)}>
              <TbKeyframes aria-hidden="true" />
            </button>
          )}
        </div>
        {error && (
          <p className="form-status form-status--error" role="alert">
            {error}
          </p>
        )}
        <div className="panel-group">
          <h2 className="panel-group__title">{picture ? s.chartPicture : s.chart}</h2>
          <FrameChart items={items} index={index} onPick={setIndex} label={picture ? s.chartPicture : s.chart} format={(at) => `${at.index + 1} · ${at.bytes == null ? `${num(at.duration * 1000, locale, 0)} ms` : kb(at.bytes, locale)}`} />
          {!picture && (
            <ul className="codec-legend">
              <li>
                <i style={{ background: KEY }} /> {s.key}
              </li>
              <li>
                <i style={{ background: DELTA }} /> {s.delta}
              </li>
            </ul>
          )}
          <p className="field-hint">{s.chartHint}</p>
        </div>
      </div>
      <aside className="bgr-panel">
        <div className="panel-group">
          <h2 className="panel-group__title">{s.summary}</h2>
          <dl className="codec-facts" data-testid="codec-summary">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="panel-group">
          <h2 className="panel-group__title">{s.frameOf.replace('{n}', index + 1).replace('{total}', items.length)}</h2>
          <Choice label={s.plane} options={Object.entries(s.planes)} value={plane} onChange={setPlane} />
          <dl className="codec-facts" data-testid="codec-frame">
            {[
              [s.details.time, `${num(item.time, locale, 3)} s`],
              !picture && [s.details.bytes, `${kb(item.bytes, locale)} (${item.key ? s.key : s.delta})`],
              ...(info ? ['format', 'coded', 'display', 'color', 'range'].map((key) => [s.details[key], info[key]]) : []),
            ]
              .filter(Boolean)
              .map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          <div className="tool-actions">
            <button type="button" className="social-btn" disabled={!decodable} onClick={() => canvas.current.toBlob((blob) => saveBlob(blob, `${base}-${index + 1}.png`))}>
              <TbPhotoDown aria-hidden="true" /> {s.savePng}
            </button>
            <button type="button" className="social-btn" onClick={() => saveText(framesCsv(media), `${base}-frames.csv`, 'text/csv')}>
              <TbTable aria-hidden="true" /> {t.codecLab.saveCsv}
            </button>
          </div>
        </div>
        {!picture && decodable && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.benchmark}</h2>
            {speeds && speeds !== 'busy' && (
              <dl className="codec-facts" data-testid="codec-speed">
                <div>
                  <dt>{s.hardware}</dt>
                  <dd>{speed(speeds['prefer-hardware'])}</dd>
                </div>
                <div>
                  <dt>{s.software}</dt>
                  <dd>{speed(speeds['prefer-software'])}</dd>
                </div>
              </dl>
            )}
            <div className="tool-actions">
              <button
                type="button"
                className="social-btn"
                disabled={speeds === 'busy'}
                onClick={async () => {
                  setSpeeds('busy');
                  setSpeeds(await media.benchmark().catch(() => ({})));
                }}
              >
                {speeds === 'busy' ? s.benchmarkBusy : s.benchmarkRun}
              </button>
            </div>
          </div>
        )}
        <div className="tool-actions">
          <button type="button" className="social-btn" onClick={() => setMedia(null)}>
            {s.other}
          </button>
        </div>
        <p className="field-hint">{t.autoSubtitles.privacy}</p>
      </aside>
    </div>
  );
}
