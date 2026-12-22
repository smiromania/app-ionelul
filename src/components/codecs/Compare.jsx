import { useEffect, useRef, useState } from 'react';
import { TbBraces, TbDownload, TbFlask, TbTable } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { NAMES, VIDEO } from '../../tools/codecs/config';
import { bdRate } from '../../tools/codecs/quality';
import { saveBlob } from '../../tools/files';
import { createClient } from '../../tools/onnx/client';
import AiJob from '../tool/AiJob';
import RangeField from '../tool/RangeField';
import { Choice, Select } from './common';
import { kb, num, saveText } from './format';
import RateChart from './RateChart';

const LADDER = [250, 500, 1000, 2000, 4000, 8000];
const HARDWARE = { any: 'no-preference', hw: 'prefer-hardware', sw: 'prefer-software' };
const toggle = (list, value) => (list.includes(value) ? list.filter((other) => other !== value) : [...list, value]);
const nameOf = (run) => `${NAMES[run.family]}, ${run.kbps} kb/s`;

function toCsv(results) {
  const keys = ['family', 'codec', 'kbps', 'realKbps', 'bytes', 'frames', 'keyframes', 'dropped', 'psnr', 'worstPsnr', 'ssim', 'encodeFps', 'decodeFps', 'hardware', 'latency', 'mode', 'error'];
  return `${[keys.join(','), ...results.map((run) => keys.map((key) => (typeof run[key] === 'number' ? Number(run[key].toFixed(4)) : (run[key] ?? ''))).join(','))].join('\n')}\n`;
}

/** Two pictures of the same moment with a divider, or their difference. */
function Look({ clip, results }) {
  const { t } = useI18n();
  const s = t.codecLab.compare;
  const done = results.filter((run) => run.shots?.length);
  const [left, setLeft] = useState('original');
  const [right, setRight] = useState('0');
  const [moment, setMoment] = useState('middle');
  const [split, setSplit] = useState(50);
  const [difference, setDifference] = useState(false);
  const canvas = useRef(null);
  const [images, setImages] = useState(null);

  const slot = ['start', 'middle', 'end'].indexOf(moment);
  const shot = (id) => (id === 'original' ? clip.shots : done[id]?.shots)?.[slot];
  const [a, b] = [shot(left), shot(right)];
  useEffect(() => {
    let gone = false;
    if (a && b) Promise.all([a, b].map((blob) => createImageBitmap(blob))).then((pair) => !gone && setImages(pair));
    return () => {
      gone = true;
    };
  }, [a, b]);
  useEffect(() => {
    if (!images) return;
    const { width, height } = images[0];
    Object.assign(canvas.current, { width, height });
    const ctx = canvas.current.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(images[0], 0, 0);
    if (difference) {
      const first = ctx.getImageData(0, 0, width, height);
      ctx.drawImage(images[1], 0, 0);
      const second = ctx.getImageData(0, 0, width, height).data;
      for (let i = 0; i < second.length; i++) if (i % 4 !== 3) first.data[i] = Math.abs(first.data[i] - second[i]) * 8;
      ctx.putImageData(first, 0, 0);
      return;
    }
    const at = Math.round((width * split) / 100);
    if (at < width) ctx.drawImage(images[1], at, 0, width - at, height, at, 0, width - at, height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(at - 1, 0, 2, height);
  }, [images, split, difference]);

  if (!done.length) return null;
  const options = [['original', s.original], ...done.map((run, i) => [String(i), nameOf(run)])];
  return (
    <div className="panel-group">
      <h2 className="panel-group__title">{s.look}</h2>
      <div className="codec-columns">
        <Select id="codec-left" label={s.left} value={left} options={options} onChange={setLeft} />
        <Select id="codec-right" label={s.right} value={right} options={options} onChange={setRight} />
      </div>
      <Choice label={s.moment} options={Object.entries(s.moments)} value={moment} onChange={setMoment} />
      <canvas ref={canvas} className="codec-frame" data-testid="codec-look" />
      {!difference && <RangeField label={s.divider} value={split} min={0} max={100} unit="%" onChange={setSplit} />}
      <label className="check-field">
        <input type="checkbox" checked={difference} onChange={(e) => setDifference(e.target.checked)} />
        {s.difference}
      </label>
    </div>
  );
}

export default function Compare() {
  const { locale, t } = useI18n();
  const s = t.codecLab.compare;
  const [source, setSource] = useState('pattern');
  const [file, setFile] = useState(null);
  const [height, setHeight] = useState('360');
  const [seconds, setSeconds] = useState(4);
  const [codecs, setCodecs] = useState(['avc', 'vp9', 'av1']);
  const [ladder, setLadder] = useState([500, 1000, 2000, 4000]);
  const [options, setOptions] = useState({ hardware: 'any', latency: 'quality', mode: 'variable', keySeconds: 2 });
  const [clip, setClip] = useState(null);
  const [results, setResults] = useState([]);
  const [metric, setMetric] = useState('psnr');
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const client = useRef(null);
  useEffect(() => () => client.current?.terminate(), []);

  const set = (key) => (value) => setOptions((old) => ({ ...old, [key]: value }));
  const runs = VIDEO.filter((family) => codecs.includes(family)).flatMap((family) =>
    [...ladder].sort((a, b) => a - b).map((kbps) => ({ family, kbps, hardware: HARDWARE[options.hardware], latency: options.latency, mode: options.mode, keySeconds: options.keySeconds })),
  );

  async function run() {
    setError(null);
    setResults([]);
    setClip(null);
    setJob({ stage: 'starting' });
    const worker = new Worker(new URL('../../tools/codecs/compare.worker.js', import.meta.url), { type: 'module' });
    const current = createClient(worker, (event) => {
      if (event.type === 'source') setClip(event);
      else if (event.type === 'run') setResults((old) => [...old, event.result]);
      else if (event.type === 'progress') setJob({ stage: 'working', share: event.done / event.total });
    });
    client.current = current;
    try {
      await current.call({ type: 'compare', source: { file: source === 'file' ? file : null, height: Number(height), seconds, fps: 30 }, runs });
    } catch (runError) {
      if (runError.message !== 'cancelled') {
        console.warn(runError);
        setError(t.codecLab.failed);
      }
    } finally {
      worker.terminate();
      client.current = null;
      setJob(null);
    }
  }

  const good = results.filter((result) => !result.error);
  const curve = (family) => good.filter((result) => result.family === family).map((result) => ({ kbps: result.realKbps, psnr: result.psnr }));
  const families = VIDEO.filter((family) => curve(family).length);
  const anchor = families[0];
  const rates = families.slice(1).map((family) => [family, bdRate(curve(anchor), curve(family))]);
  const report = () => ({
    browser: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    clip: { source, width: clip.width, height: clip.height, fps: clip.fps, frames: clip.frames },
    bdRate: { anchor, percent: Object.fromEntries(rates) },
    results: results.map((result) => ({ ...result, shots: undefined, file: undefined })),
  });

  return (
    <div className="bgr-workspace">
      <div className="pdf-main">
        {job && <AiJob job={job} onCancel={() => client.current?.terminate()} />}
        {error && (
          <p className="form-status form-status--error" role="alert">
            {error}
          </p>
        )}
        {!clip && !job && <p className="codec-empty">{s.patternHint}</p>}
        {clip && <p className="field-hint">{s.clip.replace('{width}', clip.width).replace('{height}', clip.height).replace('{fps}', num(clip.fps, locale, 0)).replace('{frames}', clip.frames)}</p>}
        {good.length > 1 && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.chart}</h2>
            <Choice label={s.chart} options={[['psnr', 'PSNR'], ['ssim', 'SSIM']]} value={metric} onChange={setMetric} />
            <RateChart results={results} metric={metric} label={s.chart} axis={metric === 'psnr' ? 'PSNR, dB' : 'SSIM'} format={(point) => `${NAMES[point.family]} · ${num(point.realKbps, locale, 0)} kb/s · ${metric === 'psnr' ? `${num(point.psnr, locale, 2)} dB` : num(point.ssim, locale, 4)}`} />
            <p className="field-hint">{s.chartHint}</p>
          </div>
        )}
        {results.length > 0 && (
          <div className="panel-group">
            <h2 className="panel-group__title">{s.table}</h2>
            <div className="codec-scroll">
              <table className="codec-table codec-table--numbers" data-testid="codec-results">
                <thead>
                  <tr>
                    <th scope="col">{t.codecLab.codec}</th>
                    {['target', 'real', 'size', 'psnr', 'worst', 'ssim', 'encode', 'decode'].map((key) => (
                      <th key={key} scope="col">
                        {{ psnr: 'PSNR', ssim: 'SSIM' }[key] ?? s.columns[key]}
                        <small>{{ target: 'kb/s', real: 'kb/s', psnr: 'dB', worst: 'dB', encode: s.fps, decode: s.fps }[key]}</small>
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {results.map((result) => (
                    <tr key={`${result.family}-${result.kbps}`}>
                      <th scope="row">{NAMES[result.family]}</th>
                      <td>{result.kbps}</td>
                      {result.error ? (
                        <td colSpan={8} className="codec-no">
                          {result.error === 'unsupported' ? t.codecLab.unsupported : t.codecLab.runFailed}
                        </td>
                      ) : (
                        <>
                          <td>{num(result.realKbps, locale, 0)}</td>
                          <td>{kb(result.bytes, locale)}</td>
                          <td>{num(result.psnr, locale, 2)}</td>
                          <td>{num(result.worstPsnr, locale, 2)}</td>
                          <td>{num(result.ssim, locale, 4)}</td>
                          <td>{num(result.encodeFps, locale, 0)}</td>
                          <td>{num(result.decodeFps, locale, 0)}</td>
                          <td>
                            <button type="button" className="icon-btn" aria-label={t.codecLab.save.replace('{name}', nameOf(result))} onClick={() => saveBlob(result.file.blob, `${result.family}-${result.kbps}.${result.file.ext}`)}>
                              <TbDownload aria-hidden="true" />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rates.some(([, rate]) => rate != null) && (
              <>
                <h3 className="codec-sub">BD-rate</h3>
                <dl className="codec-facts" data-testid="codec-bd">
                  {rates.map(([family, rate]) => (
                    <div key={family}>
                      <dt>{NAMES[family]}</dt>
                      <dd>{rate == null ? '–' : `${rate > 0 ? '+' : ''}${num(rate, locale)}%`}</dd>
                    </div>
                  ))}
                </dl>
                <p className="field-hint">{s.bdHint.replace('{anchor}', NAMES[anchor])}</p>
              </>
            )}
            {!job && (
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => saveText(toCsv(results), 'codec-comparison.csv', 'text/csv')}>
                  <TbTable aria-hidden="true" /> {t.codecLab.saveCsv}
                </button>
                <button type="button" className="social-btn" disabled={!clip} onClick={() => saveText(JSON.stringify(report(), null, 2), 'codec-comparison.json', 'application/json')}>
                  <TbBraces aria-hidden="true" /> {t.codecLab.saveJson}
                </button>
              </div>
            )}
            <p className="field-hint">{s.methodHint}</p>
          </div>
        )}
        {clip && !job && <Look clip={clip} results={results} />}
      </div>
      <aside className="bgr-panel">
        <fieldset className="panel-group" disabled={Boolean(job)}>
          <legend className="panel-group__title">{s.source}</legend>
          <Choice label={s.source} options={[['pattern', s.pattern], ['file', s.file]]} value={source} onChange={setSource} />
          {source === 'file' && <input type="file" accept="video/*,.mkv,.mov" aria-label={s.file} onChange={(e) => setFile(e.target.files[0] ?? null)} />}
          <Select id="codec-height" label={s.height} value={height} options={[180, 360, 540, 720, 1080].map((size) => [String(size), `${size} px`])} onChange={setHeight} />
          <RangeField label={s.seconds} value={seconds} min={1} max={10} unit=" s" onChange={setSeconds} />
        </fieldset>
        <fieldset className="panel-group" disabled={Boolean(job)}>
          <legend className="panel-group__title">{s.codecs}</legend>
          {VIDEO.map((family) => (
            <label key={family} className="check-field">
              <input type="checkbox" checked={codecs.includes(family)} onChange={() => setCodecs(toggle(codecs, family))} />
              {NAMES[family]}
            </label>
          ))}
        </fieldset>
        <fieldset className="panel-group" disabled={Boolean(job)}>
          <legend className="panel-group__title">{s.bitrates}</legend>
          <div className="codec-ladder">
            {LADDER.map((kbps) => (
              <label key={kbps} className="check-field">
                <input type="checkbox" checked={ladder.includes(kbps)} onChange={() => setLadder(toggle(ladder, kbps))} />
                {`${kbps} kb/s`}
              </label>
            ))}
          </div>
          <p className="field-hint">{s.ladderHint}</p>
        </fieldset>
        <fieldset className="panel-group" disabled={Boolean(job)}>
          <legend className="panel-group__title">{s.settings}</legend>
          <Select id="codec-hardware" label={s.hardware} value={options.hardware} options={Object.entries(s.hardwareOptions)} onChange={set('hardware')} />
          <Select id="codec-latency" label={s.latency} value={options.latency} options={Object.entries(s.latencyOptions)} onChange={set('latency')} />
          <Select id="codec-mode" label={s.mode} value={options.mode} options={Object.entries(s.modeOptions)} onChange={set('mode')} />
          <RangeField label={s.keySeconds} value={options.keySeconds} min={0.5} max={10} step={0.5} unit=" s" onChange={set('keySeconds')} />
          <div className="tool-actions">
            <button type="button" className="contact-btn" disabled={!runs.length || (source === 'file' && !file)} onClick={run}>
              <TbFlask aria-hidden="true" /> {s.run.replace('{n}', runs.length)}
            </button>
          </div>
        </fieldset>
      </aside>
    </div>
  );
}
