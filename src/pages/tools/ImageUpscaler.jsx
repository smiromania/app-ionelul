import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbPhotoPlus, TbPlayerStop, TbSparkles } from 'react-icons/tb';
import CompareView from '../../components/tool/CompareView';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { CONVERTED_ACCEPT, toBrowserImage } from '../../components/tool/browserImage';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import { MODELS } from '../../tools/upscale/models';
import { megabytes } from '../../tools/restore/models';
import { canvasToBlob } from '../../tools/image/codecs';
import { sharpenCanvas } from '../../tools/image/sharpen';

const TOOL = tools.find((tool) => tool.id === 'image-upscaler');
const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp', ...CONVERTED_ACCEPT].join(',');
const FORMATS = { png: ['image/png', 'png'], jpeg: ['image/jpeg', 'jpg'], webp: ['image/webp', 'webp'] };
const TILE = 112;

/** A copy of the upscaled canvas with sharpening applied. */
function sharpenedCopy(source, amount) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.getContext('2d').drawImage(source, 0, 0);
  return sharpenCanvas(canvas, amount, 1);
}


/** Input size actually processed: the image, shrunk if the result would be too large. */
function inputSize(source, model) {
  const k = Math.min(1, MODELS[model].maxInput / Math.max(source.width, source.height));
  return { width: Math.max(1, Math.round(source.width * k)), height: Math.max(1, Math.round(source.height * k)), reduced: k < 1 };
}

function formatTime(seconds, d) {
  if (!Number.isFinite(seconds)) return '…';
  const s = Math.max(1, Math.round(seconds));
  return s < 60 ? d.seconds.replace('{n}', s) : d.minutes.replace('{n}', Math.ceil(s / 60));
}

export default function ImageUpscaler() {
  const { locale, t } = useI18n();
  const s = t.upscaler;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [source, setSource] = useState(null); // { canvas, url, name, width, height }
  const [model, setModel] = useState('x2');
  const [status, setStatus] = useState({ stage: 'idle' }); // idle | download | running | done | error
  useJobActivity(['download', 'running', 'faceModel', 'faces'].includes(status.stage));
  const [result, setResult] = useState(null); // { canvas, url, width, height }
  const [format, setFormat] = useState('png');
  const [sharpen, setSharpen] = useState(0);
  const [sharpenedUrl, setSharpenedUrl] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [faces, setFaces] = useState(false);
  const upscalerRef = useRef(null);
  const restorerRef = useRef(null);
  const startRef = useRef(0);

  useEffect(
    () => () => {
      upscalerRef.current?.terminate();
      restorerRef.current?.terminate();
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    const replace = (url) =>
      setSharpenedUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return url;
      });
    if (!result || !sharpen) {
      replace(null);
      return undefined;
    }
    // Waits for the slider to settle: sharpening a large result takes a moment.
    const timer = setTimeout(async () => {
      const blob = await canvasToBlob(sharpenedCopy(result.canvas, sharpen), 'image/png');
      if (alive) replace(URL.createObjectURL(blob));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [result, sharpen]);

  async function load([original]) {
    setLoadError(null);
    try {
      const file = await toBrowserImage(original);
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();
      setSource((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { canvas, url: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, ''), width: canvas.width, height: canvas.height };
      });
      setResult((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return null;
      });
      setStatus({ stage: 'idle' });
    } catch (error) {
      console.error(error);
      setLoadError(s.readError);
    }
  }

  async function start() {
    const size = inputSize(source, model);
    const input = document.createElement('canvas');
    input.width = size.width;
    input.height = size.height;
    const ictx = input.getContext('2d', { willReadFrequently: true });
    ictx.imageSmoothingQuality = 'high';
    ictx.drawImage(source.canvas, 0, 0, size.width, size.height);
    const { data } = ictx.getImageData(0, 0, size.width, size.height);
    const rgb = new Uint8Array(size.width * size.height * 3);
    let hasAlpha = false;
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
      rgb[j] = data[i];
      rgb[j + 1] = data[i + 1];
      rgb[j + 2] = data[i + 2];
      if (data[i + 3] < 255) hasAlpha = true;
    }

    setStatus({ stage: 'download', loaded: 0, total: 0 });
    try {
      if (!upscalerRef.current) {
        const { createUpscaler } = await import('../../tools/upscale/client');
        upscalerRef.current = createUpscaler({
          onDownload: ({ loaded, total }) => setStatus((st) => (st.stage === 'download' ? { stage: 'download', loaded, total } : st)),
          onProgress: ({ done, total }) => {
            if (done === 0) startRef.current = performance.now();
            const elapsed = (performance.now() - startRef.current) / 1000;
            setStatus({ stage: 'running', done, total, eta: done ? (elapsed / done) * (total - done) : Infinity });
          },
        });
      }
      const out = await upscalerRef.current.upscale(model, size.width, size.height, rgb);
      const canvas = document.createElement('canvas');
      canvas.width = out.width;
      canvas.height = out.height;
      const ctx = canvas.getContext('2d');
      const image = new ImageData(out.rgba, out.width, out.height);
      if (hasAlpha) {
        // The model only sees colour: transparency is enlarged smoothly and put back.
        const alpha = document.createElement('canvas');
        alpha.width = out.width;
        alpha.height = out.height;
        const actx = alpha.getContext('2d');
        actx.imageSmoothingQuality = 'high';
        actx.drawImage(input, 0, 0, out.width, out.height);
        const a = actx.getImageData(0, 0, out.width, out.height).data;
        for (let i = 3; i < a.length; i += 4) image.data[i] = a[i];
      }
      ctx.putImageData(image, 0, 0);
      let faceCount = null;
      if (faces) {
        // GFPGAN redraws each face at 512 px, so it runs on the enlarged picture.
        const { createRestorer, restoreFaces } = await import('../../tools/restore/restore');
        restorerRef.current ??= createRestorer({
          onDownload: ({ loaded, total }) => setStatus({ stage: 'faceModel', pct: Math.round((loaded / total) * 100) }),
        });
        setStatus({ stage: 'faces', done: 0, total: 0 });
        faceCount = await restoreFaces(canvas, restorerRef.current, {
          onFace: (done, total) => setStatus((st) => (st.stage === 'faceModel' ? st : { stage: 'faces', done, total })),
        });
      }
      const blob = await canvasToBlob(canvas, 'image/png');
      setResult((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { canvas, url: URL.createObjectURL(blob), width: out.width, height: out.height, model, faces: faceCount };
      });
      setStatus({ stage: 'done', seconds: (performance.now() - startRef.current) / 1000 });
    } catch (error) {
      if (error.message === 'cancelled') return;
      console.error(error);
      setStatus({ stage: 'error' });
    }
  }

  function cancel() {
    upscalerRef.current?.terminate();
    upscalerRef.current = null;
    restorerRef.current?.terminate();
    restorerRef.current = null;
    setStatus({ stage: 'idle' });
  }

  async function download() {
    const [mime, ext] = FORMATS[format];
    const image = sharpen ? sharpenedCopy(result.canvas, sharpen) : result.canvas;
    let canvas = image;
    if (format === 'jpeg') {
      // JPG has no transparency: flatten on white.
      canvas = document.createElement('canvas');
      canvas.width = result.width;
      canvas.height = result.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
    }
    const blob = await canvasToBlob(canvas, mime, format === 'png' ? undefined : 0.95);
    saveBlob(blob, `${source.name}-${MODELS[result.model].scale}x.${ext}`);
  }

  const size = source && inputSize(source, model);
  const busy = ['download', 'running', 'faceModel', 'faces'].includes(status.stage);
  const tiles = size ? Math.ceil(size.width / TILE) * Math.ceil(size.height / TILE) : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!source ? (
        <FileDrop
          onFiles={load}
          accept={ACCEPT}
          icon={TbPhotoPlus}
          title={t.tool.drop.title}
          hint={t.tool.drop.hint}
          formats={t.tool.drop.formats}
          cameraLabel={t.tool.drop.camera}
          error={loadError ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {result ? (
              <CompareView before={source.url} after={sharpenedUrl ?? result.url} beforeLabel={s.before} afterLabel={s.after} label={s.compare} />
            ) : (
              <div className="cp-image up-preview">
                <img src={source.url} alt={source.name} />
              </div>
            )}
            {result && <p className="field-hint">{s.compareHint}</p>}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <div className="field">
                <span className="field-label">{s.model}</span>
                <div className="up-models" role="radiogroup">
                  {Object.keys(MODELS).map((key) => (
                    <label key={key} className={`up-model${model === key ? ' active' : ''}`}>
                      <input type="radio" name="up-model" className="visually-hidden" checked={model === key} disabled={busy} onChange={() => setModel(key)} />
                      <strong>{s.models[key].name}</strong>
                      <span>{s.models[key].text}</span>
                    </label>
                  ))}
                </div>
              </div>
              <p className="field-hint">
                {s.sizes
                  .replace('{w}', source.width)
                  .replace('{h}', source.height)
                  .replace('{ow}', size.width * MODELS[model].scale)
                  .replace('{oh}', size.height * MODELS[model].scale)}
              </p>
              {size.reduced && <p className="field-hint up-warn">{s.reduced.replace('{max}', MODELS[model].maxInput)}</p>}
              {tiles > 40 && !busy && <p className="field-hint">{s.slow.replace('{n}', tiles)}</p>}
              <label className="check-field">
                <input type="checkbox" checked={faces} disabled={busy} onChange={(e) => setFaces(e.target.checked)} />
                {s.faces}
              </label>
              <small className="field-hint">{s.facesHint.replace('{mb}', megabytes('face'))}</small>

              {busy ? (
                <div className="up-progress" role="status">
                  <div className="wc-bar">
                    <span
                      style={{
                        width: `${
                          status.stage === 'download'
                            ? status.total
                              ? (status.loaded / status.total) * 100
                              : 2
                            : status.stage === 'faceModel'
                              ? status.pct
                              : status.total
                                ? (status.done / status.total) * 100
                                : 2
                        }%`,
                      }}
                    />
                  </div>
                  <p className="field-hint">
                    {status.stage === 'download'
                      ? s.downloading.replace('{mb}', Math.round(status.total / 1e6) || 20)
                      : status.stage === 'faceModel'
                        ? s.facesDownloading.replace('{pct}', status.pct)
                        : status.stage === 'faces'
                          ? status.total
                            ? s.facesRunning.replace('{done}', Math.min(status.done + 1, status.total)).replace('{total}', status.total)
                            : s.facesFinding
                          : s.running
                          .replace('{done}', status.done)
                          .replace('{total}', status.total)
                          .replace('{eta}', formatTime(status.eta, s.time))}
                  </p>
                  <button type="button" className="social-btn" onClick={cancel}>
                    <TbPlayerStop aria-hidden="true" /> {s.cancel}
                  </button>
                </div>
              ) : (
                <button type="button" className="contact-btn" onClick={start}>
                  <TbSparkles aria-hidden="true" /> {result ? s.again : s.start}
                </button>
              )}
              {status.stage === 'error' && <p className="form-status form-status--error">{s.failed}</p>}
              {status.stage === 'done' && <p className="field-hint">{s.doneIn.replace('{t}', formatTime(status.seconds, s.time))}</p>}
              {status.stage === 'done' && result?.faces === 0 && <p className="field-hint">{s.facesNone}</p>}
            </fieldset>

            {result && (
              <fieldset className="panel-group">
                <legend>{s.save}</legend>
                <RangeField label={t.imageTools.sharpen} hint={t.imageTools.sharpenHint} value={sharpen} min={0} max={100} onChange={setSharpen} />
                <div className="field">
                  <label htmlFor="up-format">{t.imageTools.format}</label>
                  <select id="up-format" value={format} onChange={(e) => setFormat(e.target.value)}>
                    {Object.entries(FORMATS).map(([key, [, ext]]) => (
                      <option key={key} value={key}>
                        {ext.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="button" className="contact-btn" onClick={download}>
                  <TbDownload aria-hidden="true" /> {s.download.replace('{w}', result.width).replace('{h}', result.height)}
                </button>
              </fieldset>
            )}

            <label className="social-btn">
              <TbPhotoPlus aria-hidden="true" /> {s.another}
              <input
                type="file"
                accept={ACCEPT}
                className="visually-hidden"
                disabled={busy}
                onChange={(e) => {
                  if (e.target.files[0]) load([e.target.files[0]]);
                  e.target.value = '';
                }}
              />
            </label>
            <p className="field-hint">{s.privacy}</p>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="swin2sr" how={s.how} faq={s.faq} />
    </section>
  );
}
