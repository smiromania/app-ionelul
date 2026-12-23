import { useEffect, useRef, useState } from 'react';
import { TbColorPicker, TbDownload, TbLoader2, TbPhotoPlus, TbPlayerStop, TbVideo, TbWand } from 'react-icons/tb';
import JobPip from '../../components/tool/JobPip';
import FileDrop from '../../components/tool/FileDrop';
import HexColorField from '../../components/tool/HexColorField';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { toBrowserImage } from '../../components/tool/browserImage';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { formatBytes, saveBlob } from '../../tools/image/codecs';
import { VIDEO_ACCEPT } from '../../tools/media/convert';

const TOOL = tools.find((tool) => tool.id === 'video-background-remover');
const METHODS = ['fast', 'precise', 'color'];
const BACKGROUNDS = ['transparent', 'color', 'blur', 'image'];
const SIZES = [0, 1920, 1280, 854];
/** The preview is worked out at this width: quick enough to follow the sliders. */
const PREVIEW_WIDTH = 640;

const even = (value) => Math.max(2, Math.round(value / 2) * 2);
const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

export default function VideoBackgroundRemover() {
  const { locale, t } = useI18n();
  const s = t.videoBgRemover;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [video, setVideo] = useState(null); // { file, url, name, width, height, duration, fps, hasAudio }
  const [error, setError] = useState(null);
  const [method, setMethod] = useState('fast');
  const [keyColor, setKeyColor] = useState('#00b140');
  const [picking, setPicking] = useState(false);
  const [chroma, setChroma] = useState({ tolerance: 20, softness: 15, spill: 60 });
  const [mask, setMask] = useState({ cutoff: 50, feather: 1, steady: 40 });
  const [background, setBackground] = useState({ kind: 'transparent', color: '#ffffff', image: null, blur: 50 });
  const [size, setSize] = useState(0);
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [model, setModel] = useState(null); // null | { stage: 'download', share } | { stage: 'ready' }
  useJobActivity(model?.stage === 'download');
  const [job, setJob] = useState(null); // { share, frames } while exporting
  const [result, setResult] = useState(null); // { blob, url, ext }
  const videoRef = useRef(null);
  const previewRef = useRef(null);
  const segmenters = useRef({});
  const exportRef = useRef(null);
  const [frameTick, setFrameTick] = useState(0);

  useEffect(
    () => () => {
      for (const segmenter of Object.values(segmenters.current)) segmenter.then((made) => made.dispose()).catch(() => {});
      exportRef.current?.cancel();
    },
    [],
  );
  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  function segmenterFor(kind) {
    segmenters.current[kind] ??= import('../../tools/video-background/matte')
      .then(({ createSegmenter }) => createSegmenter(kind, { onDownload: (share) => setModel({ stage: 'download', share }) }))
      .catch((loadError) => {
        delete segmenters.current[kind];
        throw loadError;
      });
    return segmenters.current[kind];
  }

  async function load([file]) {
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const { probeVideo } = await import('../../tools/upscale/video');
      const info = await probeVideo(file);
      if (!info?.decodable) {
        setError(info ? s.undecodable : s.unreadable);
        return;
      }
      setVideo({ file, url: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, ''), ...info });
      setRange({ start: 0, end: info.duration });
    } catch (loadError) {
      console.error(loadError);
      setError(s.unreadable);
    }
  }

  /** The video element's current picture, at `width` px across. */
  function currentFrame(width) {
    const element = videoRef.current;
    const frame = document.createElement('canvas');
    frame.width = width;
    frame.height = even((video.height / video.width) * width);
    frame.getContext('2d').drawImage(element, 0, 0, frame.width, frame.height);
    return frame;
  }

  async function detectColor() {
    const { detectKeyColor, rgbToHex } = await import('../../tools/video-background/matte');
    const frame = currentFrame(PREVIEW_WIDTH);
    setKeyColor(rgbToHex(detectKeyColor(frame.getContext('2d').getImageData(0, 0, frame.width, frame.height))));
  }

  // The key colour is guessed from the first frame when the colour method is picked.
  const guessed = useRef(null);
  useEffect(() => {
    if (method !== 'color' || !video || guessed.current === video.url || !frameTick) return;
    guessed.current = video.url;
    detectColor();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per video, when its first frame is there
  }, [method, video, frameTick]);

  // Preview: the current frame through the same chain as the export.
  useEffect(() => {
    if (!video || !frameTick || !videoRef.current?.videoWidth) return undefined;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const { createFrameRenderer, hexToRgb } = await import('../../tools/video-background/matte');
        const segmenter = method === 'color' ? null : await segmenterFor(method);
        if (!alive) return;
        if (method !== 'color') setModel({ stage: 'ready' });
        const frame = currentFrame(Math.min(PREVIEW_WIDTH, video.width));
        const renderer = createFrameRenderer({
          width: frame.width,
          height: frame.height,
          method,
          segmenter,
          key: { key: hexToRgb(keyColor), ...chroma },
          mask: { ...mask, feather: mask.feather * (frame.width / video.width) },
          background,
        });
        const out = await renderer.render((ctx) => ctx.drawImage(frame, 0, 0));
        const target = previewRef.current;
        if (!alive || !target) return;
        target.width = out.width;
        target.height = out.height;
        target.getContext('2d').drawImage(out, 0, 0);
      } catch (previewError) {
        console.error(previewError);
        if (alive) setModel({ stage: 'error' });
      }
    }, 60);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- segmenterFor and currentFrame only read refs and `video`
  }, [video, frameTick, method, keyColor, chroma, mask, background]);

  function pickFrom(event) {
    if (!picking) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const frame = currentFrame(Math.min(PREVIEW_WIDTH, video.width));
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * frame.width);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * frame.height);
    const [r, g, b] = frame.getContext('2d').getImageData(x, y, 1, 1).data;
    setKeyColor(`#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
    setPicking(false);
  }

  async function chooseImage(file) {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(await toBrowserImage(file));
      setBackground((current) => ({ ...current, kind: 'image', image: bitmap }));
    } catch {
      setError(t.imageTools.invalid.replace('{name}', file.name));
    }
  }

  const outWidth = size && size < video?.width ? even(size) : even(video?.width ?? 2);
  const outHeight = video ? even((video.height / video.width) * outWidth) : 2;
  const transparent = background.kind === 'transparent';

  async function exportVideo() {
    setResult(null);
    setError(null);
    setJob({ share: 0, frames: 0 });
    try {
      const { createFrameRenderer, hexToRgb, prepareExport } = await import('../../tools/video-background/matte');
      const segmenter = method === 'color' ? null : await segmenterFor(method);
      let frames = 0;
      const renderer = createFrameRenderer({ width: outWidth, height: outHeight, method, segmenter, key: { key: hexToRgb(keyColor), ...chroma }, mask, background });
      const counted = { canvas: renderer.canvas, render: async (draw) => (setJob((current) => current && { ...current, frames: ++frames }), renderer.render(draw)) };
      const trim = range.start > 0 || range.end < video.duration ? { start: range.start, end: range.end } : undefined;
      const run = await prepareExport(video.file, { renderer: counted, transparent, trim, onProgress: (share) => setJob((current) => current && { ...current, share }) });
      exportRef.current = run;
      const { blob, ext } = await run.run();
      setResult({ blob, ext, url: URL.createObjectURL(blob) });
    } catch (exportError) {
      if (!/cancel/i.test(String(exportError?.message ?? exportError))) {
        console.error(exportError);
        setError(exportError?.code === 'unsupported' ? (transparent ? s.noAlpha : s.noEncoder) : s.error);
      }
    } finally {
      exportRef.current = null;
      setJob(null);
    }
  }

  const setStart = (value) => setRange((current) => ({ start: Math.min(value, current.end - 0.1), end: current.end }));
  const setEnd = (value) => setRange((current) => ({ start: current.start, end: Math.max(value, current.start + 0.1) }));
  const busy = job !== null;
  const seconds = Math.max(0, range.end - range.start);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!video ? (
        <FileDrop onFiles={load} accept={VIDEO_ACCEPT} title={s.drop} hint={s.dropHint} formats={s.formats} icon={TbVideo} error={error ?? undefined} />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <div className="vbg-views">
              <figure>
                <video
                  ref={videoRef}
                  src={video.url}
                  controls
                  playsInline
                  muted
                  className="sr-video"
                  onLoadedData={(event) => {
                    // Chrome fires loadeddata before the first frame is painted; drawn earlier, it is blank.
                    const element = event.currentTarget;
                    const tick = () => setFrameTick((n) => n + 1);
                    if (element.requestVideoFrameCallback) element.requestVideoFrameCallback(tick);
                    else tick();
                  }}
                  onSeeked={() => setFrameTick((n) => n + 1)}
                  onPause={() => setFrameTick((n) => n + 1)}
                />
                <figcaption>{s.original}</figcaption>
              </figure>
              <figure>
                <div className={`vbg-preview${transparent ? ' vbg-preview--checker' : ''}${picking ? ' vbg-preview--picking' : ''}`}>
                  <canvas ref={previewRef} onClick={pickFrom} aria-label={s.preview} data-testid="vbg-preview" />
                  {model?.stage === 'download' && (
                    <span className="vbg-preview__busy" role="status">
                      <TbLoader2 className="spin" aria-hidden="true" /> {s.downloading.replace('{pct}', Math.round(model.share * 100))}
                    </span>
                  )}
                </div>
                <figcaption>{picking ? s.pickHint : s.previewHint}</figcaption>
              </figure>
            </div>
            {model?.stage === 'error' && <p className="form-status form-status--error">{s.modelError}</p>}

            {result && (
              <div className="field">
                <span className="rx-title">{s.result}</span>
                <div className={`vbg-result${result.ext === 'webm' ? ' vbg-preview--checker' : ''}`}>
                  <video src={result.url} controls playsInline loop className="sr-video" />
                </div>
                <div className="tool-actions">
                  <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${video.name}-${result.ext === 'webm' ? 'transparent' : 'background'}.${result.ext}`)}>
                    <TbDownload aria-hidden="true" /> {s.download.replace('{ext}', result.ext.toUpperCase()).replace('{size}', formatBytes(result.blob.size))}
                  </button>
                </div>
                {result.ext === 'webm' && <p className="field-hint">{s.webmHint}</p>}
              </div>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.methodHeading}</legend>
              <div className="up-models" role="radiogroup" aria-label={s.methodHeading}>
                {METHODS.map((key) => (
                  <label key={key} className={`up-model${method === key ? ' active' : ''}`}>
                    <input type="radio" name="vbg-method" className="visually-hidden" checked={method === key} disabled={busy} onChange={() => setMethod(key)} />
                    <strong>{s.methods[key].name}</strong>
                    <span>{s.methods[key].text}</span>
                  </label>
                ))}
              </div>

              {method === 'color' ? (
                <>
                  <HexColorField id="vbg-key" label={s.keyColor} value={keyColor} onChange={setKeyColor} />
                  <div className="text-btn-row">
                    <button type="button" className="text-btn" onClick={detectColor} disabled={busy}>
                      <TbWand aria-hidden="true" /> {s.detect}
                    </button>
                    <button type="button" className={`text-btn${picking ? ' active' : ''}`} onClick={() => setPicking((on) => !on)} disabled={busy} aria-pressed={picking}>
                      <TbColorPicker aria-hidden="true" /> {s.pick}
                    </button>
                  </div>
                  <RangeField label={s.tolerance} hint={s.toleranceHint} value={chroma.tolerance} min={0} max={100} onChange={(tolerance) => setChroma((c) => ({ ...c, tolerance }))} />
                  <RangeField label={s.softness} value={chroma.softness} min={0} max={100} onChange={(softness) => setChroma((c) => ({ ...c, softness }))} />
                  <RangeField label={s.spill} hint={s.spillHint} value={chroma.spill} min={0} max={100} onChange={(spill) => setChroma((c) => ({ ...c, spill }))} />
                </>
              ) : (
                <>
                  <RangeField label={s.cutoff} hint={s.cutoffHint} value={mask.cutoff} min={0} max={100} onChange={(cutoff) => setMask((m) => ({ ...m, cutoff }))} />
                  <RangeField label={s.feather} value={mask.feather} min={0} max={10} unit=" px" onChange={(feather) => setMask((m) => ({ ...m, feather }))} />
                  <RangeField label={s.steady} hint={s.steadyHint} value={mask.steady} min={0} max={90} onChange={(steady) => setMask((m) => ({ ...m, steady }))} />
                </>
              )}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.backgroundHeading}</legend>
              <div className="segmented segmented--wrap vf-modes" role="radiogroup" aria-label={s.backgroundHeading}>
                {BACKGROUNDS.map((key) => (
                  <label key={key} className={background.kind === key ? 'active' : ''}>
                    <input
                      type="radio"
                      name="vbg-background"
                      value={key}
                      checked={background.kind === key}
                      disabled={busy}
                      onChange={() => setBackground((current) => ({ ...current, kind: key }))}
                      className="visually-hidden"
                    />
                    {s.backgrounds[key]}
                  </label>
                ))}
              </div>
              {background.kind === 'color' && <HexColorField id="vbg-bg" label={s.bgColor} value={background.color} onChange={(color) => setBackground((current) => ({ ...current, color }))} />}
              {background.kind === 'blur' && <RangeField label={s.blur} value={background.blur} min={10} max={100} onChange={(blur) => setBackground((current) => ({ ...current, blur }))} />}
              {background.kind === 'image' && (
                <label className="social-btn">
                  <TbPhotoPlus aria-hidden="true" /> {background.image ? s.otherImage : s.chooseImage}
                  <input
                    type="file"
                    accept="image/*,.jxl"
                    className="visually-hidden"
                    onChange={(event) => {
                      chooseImage(event.target.files[0]);
                      event.target.value = '';
                    }}
                  />
                </label>
              )}
              <p className="field-hint">{transparent ? s.transparentHint : s.mp4Hint}</p>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.exportHeading}</legend>
              <RangeField label={s.start} value={Number(range.start.toFixed(1))} min={0} max={Number(video.duration.toFixed(1))} step={0.1} unit=" s" onChange={setStart} />
              <RangeField label={s.end} value={Number(range.end.toFixed(1))} min={0} max={Number(video.duration.toFixed(1))} step={0.1} unit=" s" onChange={setEnd} />
              <div className="field">
                <label htmlFor="vbg-size">{s.size}</label>
                <select id="vbg-size" value={size} onChange={(event) => setSize(Number(event.target.value))} disabled={busy}>
                  {SIZES.filter((width) => !width || width < video.width).map((width) => (
                    <option key={width} value={width}>
                      {width ? s.sizeWidth.replace('{w}', width) : s.sizeOriginal.replace('{w}', video.width).replace('{h}', video.height)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="field-hint">
                {s.summary
                  .replace('{length}', clock(seconds))
                  .replace('{frames}', Math.round(seconds * video.fps))
                  .replace('{w}', outWidth)
                  .replace('{h}', outHeight)}
              </p>
              {method === 'precise' && seconds > 20 && !busy && <p className="field-hint up-warn">{s.slow}</p>}

              {busy ? (
                <div className="up-progress" role="status">
                  <div className="wc-bar">
                    <span style={{ width: `${Math.max(2, job.share * 100)}%` }} />
                  </div>
                  <p className="field-hint">{s.working.replace('{pct}', Math.round(job.share * 100)).replace('{frames}', job.frames)}</p>
                  <div className="tool-actions">
                    <button type="button" className="social-btn" onClick={() => exportRef.current?.cancel()}>
                      <TbPlayerStop aria-hidden="true" /> {s.stop}
                    </button>
                    <JobPip value={job.share} text={s.working.replace('{pct}', Math.round(job.share * 100)).replace('{frames}', job.frames)} />
                  </div>
                </div>
              ) : (
                <button type="button" className="contact-btn" onClick={exportVideo} disabled={background.kind === 'image' && !background.image}>
                  <TbVideo aria-hidden="true" /> {s.run.replace('{ext}', transparent ? 'WebM' : 'MP4')}
                </button>
              )}
              {error && (
                <p className="form-status form-status--error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className="text-btn"
                disabled={busy}
                onClick={() => {
                  setVideo(null);
                  setResult(null);
                  guessed.current = null;
                }}
              >
                {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="videoBackground" how={s.how} faq={s.faq} />
    </section>
  );
}
