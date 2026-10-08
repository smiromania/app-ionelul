import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbFaceId, TbFileZip, TbLoader2, TbPhotoPlus, TbTrash, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import RedactStage from '../../tools/pdf/RedactStage';
import { INPUT_ACCEPT, decodeFile, isSupportedInput, saveBlob } from '../../tools/image/codecs';

const TOOL = tools.find((tool) => tool.id === 'blur-faces');
const PREVIEW_MAX = 1400;
const DEFAULTS = { effect: 'blur', strength: 60, shape: 'ellipse', padding: 20, sensitivity: 50 };

let nextId = 1;

function canvasOf(bitmap, max = Infinity) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Grows a box by `padding` % on every side, staying inside the image. */
function padded(box, padding) {
  const px = box.w * (padding / 100);
  const py = box.h * (padding / 100);
  const x = Math.max(0, box.x - px);
  const y = Math.max(0, box.y - py);
  return { x, y, w: Math.min(1 - x, box.w + 2 * px), h: Math.min(1 - y, box.h + 2 * py) };
}

/** Draws the image with every box blurred / pixelated / covered. */
function render(source, boxes, s) {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(source, 0, 0);
  for (const raw of boxes) {
    const box = raw.auto ? padded(raw, s.padding) : raw;
    const x = box.x * out.width;
    const y = box.y * out.height;
    const w = box.w * out.width;
    const h = box.h * out.height;
    const size = Math.min(w, h);
    ctx.save();
    ctx.beginPath();
    if (s.shape === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.rect(x, y, w, h);
    ctx.clip();
    if (s.effect === 'solid') {
      ctx.fillStyle = '#000';
      ctx.fillRect(x, y, w, h);
    } else if (s.effect === 'pixelate') {
      const block = Math.max(2, size * (0.03 + (s.strength / 100) * 0.2));
      const tiny = document.createElement('canvas');
      tiny.width = Math.max(1, Math.round(w / block));
      tiny.height = Math.max(1, Math.round(h / block));
      tiny.getContext('2d').drawImage(source, x, y, w, h, 0, 0, tiny.width, tiny.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tiny, x, y, w, h);
    } else {
      // Blur, drawn twice so even a strong blur leaves no recognisable detail.
      ctx.filter = `blur(${Math.max(2, size * (0.04 + (s.strength / 100) * 0.22))}px)`;
      ctx.drawImage(source, 0, 0);
      ctx.drawImage(out, 0, 0);
    }
    ctx.restore();
  }
  return out;
}

export default function BlurFaces() {
  const { locale, t } = useI18n();
  const s = t.blurFaces;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [items, setItems] = useState([]); // { id, name, type, boxes, status }
  const [selectedId, setSelectedId] = useState(null);
  const [settings, setSettings] = useState(DEFAULTS);
  const [preview, setPreview] = useState(null); // { id, url, aspect }
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const bitmaps = useRef(new Map());
  const set = (key) => (value) => setSettings((current) => ({ ...current, [key]: value }));

  const update = (id, patch) => setItems((current) => current.map((item) => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item)));

  async function detect(id) {
    update(id, { status: 'detecting' });
    try {
      const { detectFaces } = await import('../../tools/faces');
      const faces = await detectFaces(canvasOf(bitmaps.current.get(id), 2048), 0.2);
      update(id, (item) => ({
        status: 'done',
        boxes: [...item.boxes.filter((box) => !box.auto), ...faces.map((face) => ({ id: nextId++, ...face, auto: true }))],
      }));
    } catch (error) {
      console.error(error);
      update(id, { status: 'error' });
    }
  }

  async function addFiles(files) {
    const failed = [];
    for (const file of files) {
      if (!isSupportedInput(file)) {
        failed.push(t.imageTools.invalid.replace('{name}', file.name));
        continue;
      }
      try {
        const bitmap = await decodeFile(file);
        const id = nextId++;
        bitmaps.current.set(id, bitmap);
        setItems((current) => [...current, { id, name: file.name, type: file.type, boxes: [], status: 'detecting' }]);
        setSelectedId((current) => current ?? id);
        detect(id);
      } catch (error) {
        console.error(error);
        failed.push(t.imageTools.invalid.replace('{name}', file.name));
      }
    }
    setErrors(failed);
  }

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const visibleBoxes = (item) => item.boxes.filter((box) => !box.auto || box.score * 100 >= 100 - settings.sensitivity);

  // Live preview of the effect for the selected image.
  const previewKey = selected ? JSON.stringify([selected.id, visibleBoxes(selected), settings]) : '';
  useEffect(() => {
    if (!selected) return undefined;
    const timer = setTimeout(() => {
      const source = canvasOf(bitmaps.current.get(selected.id), PREVIEW_MAX);
      const out = render(source, visibleBoxes(selected), settings);
      setPreview({ id: selected.id, url: out.toDataURL('image/jpeg', 0.85), aspect: out.width / out.height });
    }, 60);
    return () => clearTimeout(timer);
    // previewKey captures the selected image, its boxes and the settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  async function exportItem(item) {
    const out = render(canvasOf(bitmaps.current.get(item.id)), visibleBoxes(item), settings);
    const type = item.type === 'image/png' || item.type === 'image/webp' ? item.type : 'image/jpeg';
    const blob = await new Promise((resolve) => out.toBlob(resolve, type, 0.92));
    const ext = { 'image/png': 'png', 'image/webp': 'webp' }[type] ?? 'jpg';
    return { blob, name: `${item.name.replace(/\.[^.]+$/, '')}-blurred.${ext}` };
  }

  async function downloadOne() {
    setBusy(true);
    try {
      const { blob, name } = await exportItem(selected);
      saveBlob(blob, name);
    } finally {
      setBusy(false);
    }
  }

  async function downloadAll() {
    setBusy(true);
    try {
      const { zipSync } = await import('fflate');
      const files = {};
      for (const item of items) {
        const { blob, name } = await exportItem(item);
        let unique = name;
        for (let n = 2; files[unique]; n++) unique = name.replace(/(\.[^.]+)$/, `-${n}$1`);
        files[unique] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
      }
      saveBlob(new Blob([zipSync(files)], { type: 'application/zip' }), 'blurred-images.zip');
    } finally {
      setBusy(false);
    }
  }

  const faceCount = selected ? visibleBoxes(selected).filter((box) => box.auto).length : 0;
  const manualCount = selected ? selected.boxes.filter((box) => !box.auto).length : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {items.length === 0 ? (
        <FileDrop
          onFiles={addFiles}
          accept={INPUT_ACCEPT}
          multiple
          icon={TbPhotoPlus}
          title={t.tool.drop.titleMultiple}
          hint={t.tool.drop.hint}
          formats={t.imageTools.formats}
          cameraLabel={t.tool.drop.camera}
          error={errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            <div className="ocr-files">
              {items.map((item) => (
                <div key={item.id} className={`ocr-file${item.id === selectedId ? ' ocr-file--selected' : ''}`}>
                  <button type="button" className="ocr-file__name" onClick={() => setSelectedId(item.id)} aria-pressed={item.id === selectedId}>
                    {item.status === 'detecting' && <TbLoader2 className="spin" aria-hidden="true" />}
                    {item.name}
                  </button>
                  <button
                    type="button"
                    className="pdf-file__remove"
                    title={s.remove}
                    onClick={() => {
                      bitmaps.current.get(item.id)?.close();
                      bitmaps.current.delete(item.id);
                      setItems((current) => current.filter((i) => i.id !== item.id));
                      if (selectedId === item.id) setSelectedId(null);
                    }}
                  >
                    <TbX aria-hidden="true" />
                    <span className="visually-hidden">{s.remove}</span>
                  </button>
                </div>
              ))}
              <label className="social-btn pdf-toolbar__add">
                <TbPhotoPlus aria-hidden="true" /> {t.imageTools.list.add}
                <input
                  type="file"
                  accept={INPUT_ACCEPT}
                  multiple
                  className="visually-hidden"
                  onChange={(event) => {
                    addFiles([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
            {selected && (
              <>
                <p className="field-hint">
                  {selected.status === 'detecting'
                    ? s.detecting
                    : selected.status === 'error'
                      ? s.detectError
                      : `${s.found.replace('{n}', faceCount)} ${manualCount ? s.manual.replace('{n}', manualCount) : ''} ${s.drawHint}`}
                </p>
                <RedactStage
                  pageUrl={preview?.id === selected.id ? preview.url : null}
                  aspect={preview?.id === selected.id ? preview.aspect : 1.5}
                  boxes={visibleBoxes(selected).map((box) => ({ ...box, ...(box.auto ? padded(box, settings.padding) : {}) }))}
                  color="transparent"
                  onAdd={(rect) => update(selected.id, (item) => ({ boxes: [...item.boxes, { id: nextId++, ...rect, auto: false }] }))}
                  onChange={(id, patch) =>
                    update(selected.id, (item) => ({
                      // Editing a detected box turns it into a manual one at its padded size.
                      boxes: item.boxes.map((box) =>
                        box.id === id ? { ...(box.auto ? padded(box, settings.padding) : box), id, ...patch, auto: false } : box,
                      ),
                    }))
                  }
                  onRemove={(id) => update(selected.id, (item) => ({ boxes: item.boxes.filter((box) => box.id !== id) }))}
                  labels={s.stage}
                />
              </>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.effect}>
                {['blur', 'pixelate', 'solid'].map((effect) => (
                  <label key={effect} className={settings.effect === effect ? 'active' : ''}>
                    <input type="radio" name="bf-effect" checked={settings.effect === effect} onChange={() => set('effect')(effect)} className="visually-hidden" />
                    {s.effects[effect]}
                  </label>
                ))}
              </div>
              {settings.effect !== 'solid' && (
                <RangeField label={s.strength} value={settings.strength} min={10} max={100} unit="%" onChange={set('strength')} />
              )}
              <div className="segmented" role="radiogroup" aria-label={s.shape}>
                {['ellipse', 'rect'].map((shape) => (
                  <label key={shape} className={settings.shape === shape ? 'active' : ''}>
                    <input type="radio" name="bf-shape" checked={settings.shape === shape} onChange={() => set('shape')(shape)} className="visually-hidden" />
                    {s.shapes[shape]}
                  </label>
                ))}
              </div>
              <RangeField label={s.padding} hint={s.paddingHint} value={settings.padding} min={0} max={60} unit="%" onChange={set('padding')} />
              <RangeField label={s.sensitivity} hint={s.sensitivityHint} value={settings.sensitivity} min={10} max={80} unit="%" onChange={set('sensitivity')} />
              {selected && (
                <div className="tool-actions">
                  <button type="button" className="text-btn" onClick={() => detect(selected.id)}>
                    <TbFaceId aria-hidden="true" /> {s.redetect}
                  </button>
                  <button type="button" className="text-btn" onClick={() => update(selected.id, { boxes: [] })}>
                    <TbTrash aria-hidden="true" /> {s.clearBoxes}
                  </button>
                </div>
              )}
            </fieldset>
            <fieldset className="panel-group">
              <legend>{s.export}</legend>
              <div className="tool-actions">
                <button type="button" className="contact-btn" disabled={!selected || busy} onClick={downloadOne}>
                  <TbDownload aria-hidden="true" /> {s.download}
                </button>
                {items.length > 1 && (
                  <button type="button" className="social-btn" disabled={busy} onClick={downloadAll}>
                    <TbFileZip aria-hidden="true" /> {s.downloadAll.replace('{n}', items.length)}
                  </button>
                )}
              </div>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="mediapipe" how={s.how} faq={s.faq} />
    </section>
  );
}
