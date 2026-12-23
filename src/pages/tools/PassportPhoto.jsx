import { useEffect, useMemo, useRef, useState } from 'react';
import { TbArrowBackUp, TbCircleCheck, TbAlertTriangle, TbDownload, TbFileTypePdf, TbPhotoPlus } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { INPUT_ACCEPT, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';
import { BACKGROUNDS, OUTPUT_DPI, PRESETS, layout, measureHead, renderPhoto, renderSheet } from '../../tools/passport';

const TOOL = tools.find((tool) => tool.id === 'passport-photo');
/** Working resolution: plenty for 600 DPI on a 35x45 mm photo. */
const WORK_MAX = 2400;
const PREVIEW_DPI = 150;
/** Segmenter input size, as in the background remover. */
const MODEL_INPUT = 1024;
const SHEETS = { photo: { w: 152.4, h: 101.6 }, a4: { w: 210, h: 297 } };
const DEFAULT_ADJUST = { scale: 1, offsetX: 0, offsetY: 0, straighten: true };

function canvasOf(bitmap, max) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function PassportPhoto() {
  const { locale, t } = useI18n();
  const s = t.passport;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [presetKey, setPresetKey] = useState(locale === 'ro' ? 'ro-passport' : 'schengen');
  const [custom, setCustom] = useState({ w: 35, h: 45, headMin: 32, headMax: 36 });
  const [background, setBackground] = useState('white');
  const [adjust, setAdjust] = useState(DEFAULT_ADJUST);
  const [stage, setStage] = useState('idle'); // idle | face | background | ready | error
  useJobActivity(stage === 'face' || stage === 'background');
  const [errorKey, setErrorKey] = useState(null);
  const [work, setWork] = useState(null); // { source, mask, head }
  const segmenterRef = useRef(null);

  const preset = presetKey === 'custom' ? custom : PRESETS[presetKey];

  async function load(files) {
    const file = files.find(isSupportedInput);
    if (!file) return;
    setStage('face');
    setErrorKey(null);
    setAdjust(DEFAULT_ADJUST);
    try {
      const bitmap = await decodeFile(file);
      const source = canvasOf(bitmap, WORK_MAX);
      bitmap.close();
      const { faceLandmarks } = await import('../../tools/faces');
      const landmarks = await faceLandmarks(source);
      if (!landmarks) {
        setStage('error');
        setErrorKey('noFace');
        return;
      }
      // The person mask gives the top of the head and the new background.
      setStage('background');
      const { createSegmenter } = await import('../../tools/background-remover/segmenter');
      segmenterRef.current ??= createSegmenter({});
      const { rasterize, release, resizeMask } = await import('../../tools/background-remover/compose');
      const inputCanvas = rasterize(source, MODEL_INPUT, MODEL_INPUT);
      const input = inputCanvas.getContext('2d').getImageData(0, 0, MODEL_INPUT, MODEL_INPUT);
      release(inputCanvas);
      const result = await segmenterRef.current.segment(input);
      const mask = resizeMask(result.mask, result.width, result.height, source.width, source.height);
      setWork({ source, mask, head: measureHead(landmarks, mask, source.width, source.height) });
      setStage('ready');
    } catch (error) {
      console.error(error);
      setStage('error');
      setErrorKey('failed');
    }
  }

  useEffect(() => () => segmenterRef.current?.terminate(), []);

  // The person on the chosen background, at working resolution.
  const person = useMemo(() => {
    if (!work) return null;
    const { source, mask } = work;
    const color = BACKGROUNDS[background];
    if (!color) return source;
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const d = image.data;
    for (let i = 0; i < mask.length; i++) {
      const a = mask[i] / 255;
      const p = i * 4;
      d[p] = d[p] * a + r * (1 - a);
      d[p + 1] = d[p + 1] * a + g * (1 - a);
      d[p + 2] = d[p + 2] * a + b * (1 - a);
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }, [work, background]);

  const previewUrl = useMemo(
    () => (person ? renderPhoto(person, work.head, preset, adjust, PREVIEW_DPI, BACKGROUNDS[background]).toDataURL('image/jpeg', 0.9) : null),
    [person, work, preset, adjust, background],
  );

  const place = layout(preset, adjust);
  const head = work?.head;
  const checks = head
    ? [
        { key: 'headSize', ok: place.head >= preset.headMin - 0.05 && place.head <= preset.headMax + 0.05, value: `${place.head.toFixed(1)} mm` },
        { key: 'level', ok: adjust.straighten || Math.abs(head.tilt) < 3, value: `${Math.abs(head.tilt).toFixed(1)}°` },
        { key: 'centered', ok: Math.abs(adjust.offsetX) <= preset.w * 0.04, value: `${adjust.offsetX.toFixed(1)} mm` },
        { key: 'background', ok: background !== 'original', value: '' },
      ]
    : [];

  function render(dpi) {
    return renderPhoto(person, work.head, preset, adjust, dpi, BACKGROUNDS[background]);
  }

  async function downloadPhoto() {
    const blob = await new Promise((resolve) => render(OUTPUT_DPI).toBlob(resolve, 'image/jpeg', 0.95));
    saveBlob(blob, `photo-${preset.w}x${preset.h}mm.jpg`);
  }

  async function downloadSheet(kind) {
    const photo = render(300);
    const { canvas } = renderSheet(photo, preset, SHEETS[kind], 300);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    if (kind === 'photo') {
      saveBlob(blob, `photos-10x15cm-${preset.w}x${preset.h}mm.jpg`);
      return;
    }
    // A4 as a PDF so it prints at exact size ("actual size" in the print dialog).
    const { PDFDocument } = await import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const image = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const page = doc.addPage([595.28, 841.89]);
    page.drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
    saveBlob(new Blob([await doc.save()], { type: 'application/pdf' }), `photos-A4-${preset.w}x${preset.h}mm.pdf`);
  }

  const sheetCount = (kind) => {
    const sheet = SHEETS[kind];
    const cols = Math.floor((sheet.w - 8 + 3) / (preset.w + 3));
    const rows = Math.floor((sheet.h - 8 + 3) / (preset.h + 3));
    return Math.max(1, cols) * Math.max(1, rows);
  };

  const setA = (key) => (value) => setAdjust((current) => ({ ...current, [key]: value }));

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {stage === 'idle' ? (
        <FileDrop
          onFiles={load}
          accept={INPUT_ACCEPT}
          icon={TbPhotoPlus}
          title={t.tool.drop.title}
          hint={t.tool.drop.hint}
          formats={s.photoTips}
          cameraLabel={t.tool.drop.camera}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main passport-main">
            {stage === 'face' || stage === 'background' ? (
              <div className="tool-status" role="status">
                <p className="tool-status__label">{stage === 'face' ? s.findingFace : s.removingBackground}</p>
                <progress className="tool-progress" />
                <p className="field-hint">{s.firstRun}</p>
              </div>
            ) : stage === 'error' ? (
              <div className="tool-status">
                <p className="form-status form-status--error" role="alert">
                  {s.errors[errorKey]}
                </p>
                <button type="button" className="social-btn" onClick={() => setStage('idle')}>
                  <TbPhotoPlus aria-hidden="true" /> {s.another}
                </button>
              </div>
            ) : (
              <div className="passport-preview">
                <PreviewDock className="passport-photo" style={{ aspectRatio: `${preset.w} / ${preset.h}` }}>
                  {previewUrl && <img src={previewUrl} alt={s.previewAlt} />}
                  <svg viewBox={`0 0 ${preset.w} ${preset.h}`} preserveAspectRatio="none" aria-hidden="true">
                    {/* Allowed band for the top of the head and the chin. */}
                    <rect x="0" y={place.bottom - preset.headMax} width={preset.w} height={preset.headMax - preset.headMin} className="passport-band" />
                    <rect x="0" y={place.top + preset.headMin} width={preset.w} height={preset.headMax - preset.headMin} className="passport-band" />
                    <line x1="0" x2={preset.w} y1={place.top} y2={place.top} className="passport-line" />
                    <line x1="0" x2={preset.w} y1={place.bottom} y2={place.bottom} className="passport-line" />
                    <line x1={preset.w / 2} x2={preset.w / 2} y1="0" y2={preset.h} className="passport-line passport-line--center" />
                  </svg>
                </PreviewDock>
                <ul className="passport-checks">
                  {checks.map((check) => (
                    <li key={check.key} className={check.ok ? 'ok' : 'warn'}>
                      {check.ok ? <TbCircleCheck aria-hidden="true" /> : <TbAlertTriangle aria-hidden="true" />}
                      {s.checks[check.key]} {check.value && <span>{check.value}</span>}
                    </li>
                  ))}
                </ul>
                <p className="field-hint">{s.guideHint}</p>
                <button type="button" className="social-btn" onClick={() => setStage('idle')}>
                  <TbPhotoPlus aria-hidden="true" /> {s.another}
                </button>
              </div>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.document}</legend>
              <div className="field">
                <label htmlFor="pp-preset">{s.documentLabel}</label>
                <select id="pp-preset" value={presetKey} onChange={(e) => setPresetKey(e.target.value)}>
                  {[...Object.keys(PRESETS), 'custom'].map((key) => (
                    <option key={key} value={key}>
                      {s.presets[key]}
                      {PRESETS[key] && ` (${PRESETS[key].w}×${PRESETS[key].h} mm)`}
                    </option>
                  ))}
                </select>
                <small className="field-hint">
                  {s.headRule.replace('{min}', preset.headMin).replace('{max}', preset.headMax)}
                </small>
              </div>
              {presetKey === 'custom' && (
                <div className="field-row">
                  {['w', 'h', 'headMin', 'headMax'].map((key) => (
                    <div className="field" key={key}>
                      <label htmlFor={`pp-${key}`}>{s.custom[key]}</label>
                      <input
                        id={`pp-${key}`}
                        type="number"
                        min={10}
                        max={120}
                        value={custom[key]}
                        onChange={(e) => setCustom((current) => ({ ...current, [key]: Math.max(10, Number(e.target.value) || 10) }))}
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="segmented segmented--wrap" role="radiogroup" aria-label={s.background}>
                {Object.keys(BACKGROUNDS).map((key) => (
                  <label key={key} className={background === key ? 'active' : ''}>
                    <input type="radio" name="pp-bg" checked={background === key} onChange={() => setBackground(key)} className="visually-hidden" />
                    {s.backgrounds[key]}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.adjust}</legend>
              <RangeField label={s.size} value={Math.round(adjust.scale * 100)} min={85} max={115} unit="%" onChange={(v) => setA('scale')(v / 100)} />
              <RangeField label={s.horizontal} value={adjust.offsetX} min={-6} max={6} step={0.2} unit=" mm" onChange={setA('offsetX')} />
              <RangeField label={s.vertical} value={adjust.offsetY} min={-6} max={6} step={0.2} unit=" mm" onChange={setA('offsetY')} />
              <label className="check-field">
                <input type="checkbox" checked={adjust.straighten} onChange={(e) => setA('straighten')(e.target.checked)} />
                {s.straighten}
              </label>
              <button type="button" className="text-btn" onClick={() => setAdjust(DEFAULT_ADJUST)}>
                <TbArrowBackUp aria-hidden="true" /> {s.reset}
              </button>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.save}</legend>
              <div className="tool-actions">
                <button type="button" className="contact-btn" disabled={stage !== 'ready'} onClick={downloadPhoto}>
                  <TbDownload aria-hidden="true" /> {s.downloadPhoto}
                </button>
                <button type="button" className="social-btn" disabled={stage !== 'ready'} onClick={() => downloadSheet('photo')}>
                  <TbDownload aria-hidden="true" /> {s.sheetPhoto.replace('{n}', sheetCount('photo'))}
                </button>
                <button type="button" className="social-btn" disabled={stage !== 'ready'} onClick={() => downloadSheet('a4')}>
                  <TbFileTypePdf aria-hidden="true" /> {s.sheetA4.replace('{n}', sheetCount('a4'))}
                </button>
              </div>
              <p className="field-hint">{s.printHint}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="mediapipe" how={s.how} faq={s.faq} />
    </section>
  );
}
