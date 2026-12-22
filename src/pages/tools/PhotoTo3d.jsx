import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { TbDownload, TbPhotoPlus, TbPlayerPause, TbPlayerPlay } from 'react-icons/tb';
import AiJob from '../../components/tool/AiJob';
import FileDrop from '../../components/tool/FileDrop';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { rasterize, release } from '../../tools/background-remover/compose';
import { MOTIONS, cameraAt, createScene, depthCanvas, encodeClip, stereoPicture } from '../../tools/depth/scene';
import { INPUT_ACCEPT, canvasToBlob, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';

const TOOL = tools.find((tool) => tool.id === 'photo-to-3d');
const PREVIEW_MAX = 900;
const PHOTO_MAX = 2560;
const SIZES = [720, 1080, 1920];
const FPS = 30;
const REDUCED = '(prefers-reduced-motion: reduce)';
const subscribe = (onChange) => {
  const media = window.matchMedia(REDUCED);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};
const GIF = { fps: 15, max: 480 };

const fit = ({ width, height }, max) => {
  const scale = Math.min(1, max / Math.max(width, height));
  // Video encoders need even sides.
  return [width, height].map((side) => Math.max(2, Math.round((side * scale) / 2) * 2));
};

export default function PhotoTo3d() {
  const { locale, t } = useI18n();
  const s = t.photoTo3d;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { photo: canvas, depth, name }
  const [options, setOptions] = useState({ motion: 'orbit', strength: 50, focus: 40, smooth: 2, invert: false, seconds: 4, size: 1080 });
  const still = useSyncExternalStore(subscribe, () => window.matchMedia(REDUCED).matches, () => false);
  const [chosen, setChosen] = useState(null); // play or pause, once pressed
  const playing = chosen ?? !still;
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const canvasRef = useRef(null);
  const estimator = useRef(null);
  const abort = useRef(null);
  const run = useRef(0);
  const pointer = useRef(null);
  const live = useRef(options);
  const busy = Boolean(job);
  const set = (key) => (value) => setOptions((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    // The preview rests while a file is made, so both don't share the graphics card.
    live.current = { ...options, busy };
  });
  useEffect(() => {
    return () => {
      estimator.current?.terminate();
      abort.current?.abort();
    };
  }, []);

  const { smooth, invert } = options;
  useEffect(() => {
    if (!image) return undefined;
    let scene;
    try {
      scene = createScene(image.photo, depthCanvas(image.depth, { smooth, invert }));
    } catch (sceneError) {
      console.error(sceneError);
      const timer = setTimeout(() => setError(s.errors.webgl));
      return () => clearTimeout(timer);
    }
    const [width, height] = fit(image.photo, PREVIEW_MAX);
    scene.resize(width, height);
    canvasRef.current.width = width;
    canvasRef.current.height = height;
    const ctx = canvasRef.current.getContext('2d');
    let frame = 0;
    let at = 0;
    let last = performance.now();
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      const { motion, seconds, busy: resting, ...settings } = live.current;
      if (resting) {
        last = now;
        return;
      }
      if (playing) at = (at + (now - last) / 1000 / seconds) % 1;
      last = now;
      scene.draw(pointer.current ?? cameraAt(motion, at), settings);
      ctx.drawImage(scene.canvas, 0, 0);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      scene.dispose();
    };
  }, [image, playing, smooth, invert, s]);

  async function load([file]) {
    if (!file) return;
    if (!isSupportedInput(file)) {
      setError(t.tool.drop.invalid);
      return;
    }
    const id = ++run.current;
    setError(null);
    setJob({ stage: 'starting' });
    try {
      const bitmap = await decodeFile(file);
      const photo = rasterize(bitmap, ...fit(bitmap, PHOTO_MAX));
      if (!estimator.current) {
        const { createDepth } = await import('../../tools/depth/client');
        estimator.current = createDepth(({ loaded, total }) => setJob((current) => current && (loaded < total ? { stage: 'download', loaded, total } : { stage: 'starting' })));
      }
      const [w, h] = fit(photo, 1024);
      const small = rasterize(photo, w, h);
      const pixels = small.getContext('2d').getImageData(0, 0, w, h);
      release(small);
      const depth = await estimator.current.estimate(pixels);
      if (id !== run.current) return;
      setImage({ photo, depth, name: file.name.replace(/\.[^.]+$/, '') });
    } catch (loadError) {
      if (id !== run.current) return;
      console.error(loadError);
      setError(t.aiJob.error);
    } finally {
      if (id === run.current) setJob(null);
    }
  }

  function cancel() {
    if (abort.current) {
      abort.current.abort();
      return;
    }
    run.current++;
    estimator.current?.terminate();
    estimator.current = null;
    setJob(null);
  }

  /** `work(scene, update)` with a scene at `max` px on the long side. */
  async function withScene(max, work) {
    setError(null);
    setJob({ stage: 'working', share: 0 });
    abort.current = new AbortController();
    let scene = null;
    try {
      scene = createScene(image.photo, depthCanvas(image.depth, options));
      scene.resize(...fit(image.photo, max));
      await work(scene, (share) => setJob({ stage: 'working', share }));
    } catch (saveError) {
      if (saveError.message !== 'cancelled') {
        console.error(saveError);
        setError(saveError.code === 'unsupported' ? s.errors.video : t.aiJob.error);
      }
    } finally {
      scene?.dispose();
      abort.current = null;
      setJob(null);
    }
  }

  const saveVideo = () =>
    withScene(options.size, async (scene, onProgress) => {
      const frames = Math.round(options.seconds * FPS);
      const { signal } = abort.current;
      const blob = await encodeClip(scene.canvas, { frames, fps: FPS, draw: (i) => scene.draw(cameraAt(options.motion, i / frames), options), onProgress, signal });
      saveBlob(blob, `${image.name}-3d.mp4`);
    });

  const saveGif = () =>
    withScene(GIF.max, async (scene, onProgress) => {
      const { encodeGif } = await import('../../tools/image/gif');
      const count = Math.round(options.seconds * GIF.fps);
      const { signal } = abort.current;
      const frames = Array.from({ length: count }, (_, i) => {
        scene.draw(cameraAt(options.motion, i / count), options);
        return rasterize(scene.canvas, scene.canvas.width, scene.canvas.height);
      });
      const blob = await encodeGif(frames, {
        delay: 1000 / GIF.fps,
        loop: true,
        onProgress: (done) => {
          if (signal.aborted) throw new Error('cancelled');
          onProgress(done / count);
        },
      });
      release(...frames);
      saveBlob(blob, `${image.name}-3d.gif`);
    });

  const savePicture = (kind) =>
    withScene(1920, async (scene) => {
      const canvas = kind === 'depth' ? depthCanvas(image.depth, options) : stereoPicture(scene, options, kind);
      saveBlob(await canvasToBlob(canvas, 'image/png'), `${image.name}-${kind}.png`);
    });

  function follow(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.current = { x: ((event.clientX - rect.left) / rect.width) * 2 - 1, y: ((event.clientY - rect.top) / rect.height) * 2 - 1, zoom: 0 };
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!image ? (
        <>
          <FileDrop
            onFiles={load}
            accept={INPUT_ACCEPT}
            title={t.tool.drop.title}
            hint={t.tool.drop.hint}
            formats={t.imageTools.formats}
            icon={TbPhotoPlus}
            busyLabel={job ? s.measuring : undefined}
            error={error ?? undefined}
          />
          {job && <AiJob job={job} onCancel={cancel} />}
        </>
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <PreviewDock>
              <canvas ref={canvasRef} className="pe-canvas" aria-label={s.preview} onPointerMove={follow} onPointerLeave={() => (pointer.current = null)} />
            </PreviewDock>
            <p className="field-hint">{s.pointerHint}</p>
            <div className="tool-actions">
              <button type="button" className="social-btn" onClick={() => setChosen(!playing)}>
                {playing ? <TbPlayerPause aria-hidden="true" /> : <TbPlayerPlay aria-hidden="true" />} {playing ? t.vocalRemover.pause : t.vocalRemover.play}
              </button>
              <label className="social-btn">
                <TbPhotoPlus aria-hidden="true" /> {t.textOnImage.another}
                <input
                  type="file"
                  accept={INPUT_ACCEPT}
                  className="visually-hidden"
                  disabled={Boolean(job)}
                  onChange={(event) => {
                    load([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
            {job && <AiJob job={job} onCancel={cancel} />}
            {error && (
              <p className="form-status form-status--error" role="alert">
                {error}
              </p>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.motion}</legend>
              <div className="cc-buttons">
                {MOTIONS.map((key) => (
                  <button key={key} type="button" className={`cc-btn${options.motion === key ? ' active' : ''}`} aria-pressed={options.motion === key} onClick={() => set('motion')(key)}>
                    {s.motions[key]}
                  </button>
                ))}
              </div>
              <RangeField label={s.strength} value={options.strength} min={5} max={100} unit="%" onChange={set('strength')} />
              <RangeField label={s.focus} hint={s.focusHint} value={options.focus} min={0} max={100} unit="%" onChange={set('focus')} />
              <RangeField label={s.smooth} hint={s.smoothHint} value={options.smooth} min={0} max={12} onChange={set('smooth')} />
              <RangeField label={s.seconds} value={options.seconds} min={2} max={12} unit=" s" onChange={set('seconds')} />
              <label className="check-field">
                <input type="checkbox" checked={options.invert} onChange={(e) => set('invert')(e.target.checked)} />
                {s.invert}
              </label>
            </fieldset>
            <fieldset className="panel-group" disabled={Boolean(job)}>
              <legend>{t.textOnImage.save}</legend>
              <div className="field">
                <label htmlFor="p3-size">{s.size}</label>
                <select id="p3-size" value={options.size} onChange={(e) => set('size')(Number(e.target.value))}>
                  {SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size} px
                    </option>
                  ))}
                </select>
              </div>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={saveVideo}>
                  <TbDownload aria-hidden="true" /> {s.saveVideo}
                </button>
                <button type="button" className="social-btn" onClick={saveGif}>
                  <TbDownload aria-hidden="true" /> GIF
                </button>
                {['anaglyph', 'stereo', 'depth'].map((kind) => (
                  <button key={kind} type="button" className="social-btn" onClick={() => savePicture(kind)}>
                    <TbDownload aria-hidden="true" /> {s.pictures[kind]}
                  </button>
                ))}
              </div>
              <p className="field-hint">{t.textOnImage.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="depth" how={s.how} faq={s.faq} />
    </section>
  );
}
