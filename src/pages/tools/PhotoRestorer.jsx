import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbLoader2, TbPhotoPlus, TbPlayerStop, TbSparkles } from 'react-icons/tb';
import CompareView from '../../components/tool/CompareView';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useIsClient from '../../hooks/useIsClient';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { isLowMemoryDevice } from '../../tools/device';
import { INPUT_ACCEPT, canvasToBlob, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { megabytes } from '../../tools/restore/models';

const TOOL = tools.find((tool) => tool.id === 'photo-restorer');
/** Worked on at most this size: old prints are rarely sharper, and every step is full-size. */
const WORK_MAX = 3000;
const PREVIEW_MAX = 1000;
const DETAILS = [256, 384, 512];

function sizedCanvas(source, max) {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function PhotoRestorer() {
  const { locale, t } = useI18n();
  const s = t.photoRestorer;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });
  // GFPGAN and DeOldify need 1.6 GB or more, which phones close the tab over.
  const lowMemory = useIsClient() && isLowMemoryDevice();

  const [photo, setPhoto] = useState(null); // { name, type, url, width, height }
  const [error, setError] = useState(null);
  const [scratches, setScratches] = useState({ on: true, strength: 50 });
  const [faces, setFaces] = useState({ on: true, amount: 80 });
  const [colour, setColour] = useState({ on: false, detail: 384 });
  const [showMarks, setShowMarks] = useState(false);
  const [status, setStatus] = useState(null); // null | { step, ... } | { step: 'error' }
  useJobActivity(status !== null && status.step !== 'error');
  const [result, setResult] = useState(null); // { url, blob, faces }
  const originalRef = useRef(null);
  const marksRef = useRef(null);
  const previewFaces = useRef(null); // faces in the preview-size copy, for the marks preview
  const restorer = useRef(null);
  const inpainter = useRef(null);
  const runRef = useRef(0);

  useEffect(
    () => () => {
      restorer.current?.terminate();
      inpainter.current?.terminate();
    },
    [],
  );
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);
  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  async function open([file]) {
    if (!file) return;
    if (!isSupportedInput(file)) {
      setError(t.imageTools.invalid.replace('{name}', file.name));
      return;
    }
    try {
      const bitmap = await decodeFile(file);
      const canvas = sizedCanvas(bitmap, WORK_MAX);
      bitmap.close?.();
      originalRef.current = canvas;
      previewFaces.current = null;
      const { looksMonochrome } = await import('../../tools/restore/restore');
      const blob = await canvasToBlob(canvas, 'image/png');
      setColour((current) => ({ ...current, on: looksMonochrome(canvas) }));
      setPhoto({ name: file.name.replace(/\.[^.]+$/, ''), type: file.type, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height });
      setResult(null);
      setStatus(null);
      setError(null);
    } catch (err) {
      console.error(err);
      setError(t.imageTools.invalid.replace('{name}', file.name));
    }
  }

  // The marks the scratch repair would fill, shown over the photo.
  useEffect(() => {
    const view = marksRef.current;
    if (!photo || !showMarks || !scratches.on || !view) return undefined;
    const timer = setTimeout(async () => {
      const { findFaces, findScratches } = await import('../../tools/restore/restore');
      const preview = sizedCanvas(originalRef.current, PREVIEW_MAX);
      previewFaces.current ??= await findFaces(preview);
      const mask = findScratches(preview, scratches.strength, previewFaces.current);
      view.width = preview.width;
      view.height = preview.height;
      const image = new ImageData(preview.width, preview.height);
      for (let p = 0; p < mask.length; p++) if (mask[p]) image.data.set([255, 45, 85, 255], p * 4);
      view.getContext('2d').putImageData(image, 0, 0);
    }, 150);
    return () => clearTimeout(timer);
  }, [photo, showMarks, scratches]);

  function getRestorer() {
    return import('../../tools/restore/restore').then((module) => {
      restorer.current ??= module.createRestorer({
        onDownload: ({ model, loaded, total }) => setStatus((current) => ({ ...current, download: { model, pct: Math.round((loaded / total) * 100) } })),
      });
      return { module, restorer: restorer.current };
    });
  }

  const facesOn = faces.on && !lowMemory;
  const colourOn = colour.on && !lowMemory;

  async function restore() {
    const run = ++runRef.current;
    const alive = () => runRef.current === run;
    setResult(null);
    const work = sizedCanvas(originalRef.current, WORK_MAX);
    const ctx = work.getContext('2d', { willReadFrequently: true });
    let faceCount = null;
    try {
      const { module, restorer: models } = await getRestorer();
      // Faces are found first: the scratch repair leaves them to the face step.
      const found = scratches.on || facesOn ? await module.findFaces(work) : [];
      if (!alive()) return;
      if (scratches.on) {
        setStatus({ step: 'scratches' });
        const mask = module.findScratches(work, scratches.strength, found);
        if (mask.some(Boolean)) {
          if (!inpainter.current) {
            const { createInpainter } = await import('../../tools/inpaint/client');
            inpainter.current = createInpainter({
              onDownload: ({ loaded, total }) => setStatus({ step: 'scratches', download: { model: 'inpaint', pct: Math.round((loaded / total) * 100) } }),
              onProgress: ({ done, total }) => setStatus({ step: 'scratches', done, total }),
            });
          }
          const rgba = ctx.getImageData(0, 0, work.width, work.height).data;
          const filled = await inpainter.current.inpaint(work.width, work.height, rgba, mask);
          if (!alive()) return;
          ctx.putImageData(new ImageData(filled, work.width, work.height), 0, 0);
        }
      }
      if (facesOn) {
        setStatus({ step: 'faces', done: 0, total: 0 });
        faceCount = await module.restoreFaces(work, models, {
          amount: faces.amount,
          faces: found,
          onFace: (done, total) => setStatus((current) => ({ ...current, step: 'faces', done, total })),
        });
        if (!alive()) return;
      }
      if (colourOn) {
        setStatus({ step: 'colour' });
        await models.colorize(work, colour.detail);
        if (!alive()) return;
      }
      const type = photo.type === 'image/png' || photo.type === 'image/webp' ? photo.type : 'image/jpeg';
      const blob = await canvasToBlob(work, type, 0.92);
      setResult({ blob, url: URL.createObjectURL(blob), faces: faceCount, ext: { 'image/png': 'png', 'image/webp': 'webp' }[type] ?? 'jpg' });
      setStatus(null);
    } catch (err) {
      if (!alive() || err.message === 'cancelled') return;
      console.error(err);
      setStatus({ step: 'error' });
    }
  }

  function cancel() {
    runRef.current++;
    restorer.current?.terminate();
    restorer.current = null;
    inpainter.current?.terminate();
    inpainter.current = null;
    setStatus(null);
  }

  const busy = status && status.step !== 'error';
  const MODEL_NAMES = { colorize: s.models.colorize, face: s.models.face, inpaint: s.models.inpaint };
  const statusText = !busy
    ? null
    : status.download && status.download.pct < 100
      ? s.downloading.replace('{model}', MODEL_NAMES[status.download.model]).replace('{pct}', status.download.pct)
      : status.step === 'scratches'
        ? status.total > 1
          ? s.stepScratchesParts.replace('{done}', status.done).replace('{total}', status.total)
          : s.stepScratches
        : status.step === 'faces'
          ? status.total
            ? s.stepFaces.replace('{done}', Math.min(status.done + 1, status.total)).replace('{total}', status.total)
            : s.findingFaces
          : s.stepColour;
  const nothing = !scratches.on && !facesOn && !colourOn;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!photo ? (
        <FileDrop
          onFiles={open}
          accept={INPUT_ACCEPT}
          icon={TbPhotoPlus}
          title={t.tool.drop.title}
          hint={t.tool.drop.hint}
          formats={t.imageTools.formats}
          cameraLabel={t.tool.drop.camera}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {result ? (
              <CompareView before={photo.url} after={result.url} beforeLabel={s.before} afterLabel={s.after} label={s.compare} />
            ) : (
              <div className="cp-image up-preview">
                <div className="prs-frame">
                  <img src={photo.url} alt={photo.name} />
                  {showMarks && scratches.on && <canvas ref={marksRef} className="prs-marks" aria-hidden="true" />}
                </div>
              </div>
            )}
            {result && <p className="field-hint">{s.compareHint}</p>}
            {result?.faces === 0 && <p className="field-hint">{s.noFaces}</p>}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.settings}</legend>

              <label className="check-field">
                <input type="checkbox" checked={scratches.on} disabled={busy} onChange={(event) => setScratches((c) => ({ ...c, on: event.target.checked }))} />
                {s.scratches}
              </label>
              {scratches.on && (
                <>
                  <RangeField label={s.strength} hint={s.strengthHint} value={scratches.strength} min={0} max={100} onChange={(strength) => setScratches((c) => ({ ...c, strength }))} />
                  <label className="check-field">
                    <input type="checkbox" checked={showMarks} disabled={Boolean(result)} onChange={(event) => setShowMarks(event.target.checked)} />
                    {s.showMarks}
                  </label>
                </>
              )}

              <label className="check-field">
                <input type="checkbox" checked={facesOn} disabled={busy || lowMemory} onChange={(event) => setFaces((c) => ({ ...c, on: event.target.checked }))} />
                {s.faces}
              </label>
              {facesOn && <RangeField label={s.amount} hint={s.amountHint} value={faces.amount} min={10} max={100} unit="%" onChange={(amount) => setFaces((c) => ({ ...c, amount }))} />}

              <label className="check-field">
                <input type="checkbox" checked={colourOn} disabled={busy || lowMemory} onChange={(event) => setColour((c) => ({ ...c, on: event.target.checked }))} />
                {s.colour}
              </label>
              {colourOn && (
                <div className="field">
                  <label htmlFor="prs-detail">{s.detail}</label>
                  <select id="prs-detail" value={colour.detail} disabled={busy} onChange={(event) => setColour((c) => ({ ...c, detail: Number(event.target.value) }))}>
                    {DETAILS.map((size) => (
                      <option key={size} value={size}>
                        {s.details[size]}
                      </option>
                    ))}
                  </select>
                  <small className="field-hint">{s.detailHint}</small>
                </div>
              )}

              <p className="field-hint">
                {lowMemory ? s.phoneLimits : s.sizes.replace('{faces}', megabytes('face')).replace('{colour}', megabytes('colorize'))}
              </p>

              {busy ? (
                <div className="up-progress" role="status">
                  <p className="field-hint">
                    <TbLoader2 className="spin" aria-hidden="true" /> {statusText}
                  </p>
                  <button type="button" className="social-btn" onClick={cancel}>
                    <TbPlayerStop aria-hidden="true" /> {s.cancel}
                  </button>
                </div>
              ) : (
                <button type="button" className="contact-btn" onClick={restore} disabled={nothing}>
                  <TbSparkles aria-hidden="true" /> {result ? s.again : s.run}
                </button>
              )}
              {status?.step === 'error' && <p className="form-status form-status--error">{s.error}</p>}
            </fieldset>

            {result && (
              <fieldset className="panel-group">
                <legend>{s.save}</legend>
                <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, `${photo.name}-restored.${result.ext}`)}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
              </fieldset>
            )}

            <label className="social-btn">
              <TbPhotoPlus aria-hidden="true" /> {s.another}
              <input
                type="file"
                accept={INPUT_ACCEPT}
                className="visually-hidden"
                disabled={busy}
                onChange={(event) => {
                  open([...event.target.files]);
                  event.target.value = '';
                }}
              />
            </label>
            <p className="field-hint">{s.privacy}</p>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="photoRestorer" how={s.how} faq={s.faq} />
    </section>
  );
}
