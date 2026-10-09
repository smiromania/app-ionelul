import { useEffect, useMemo, useRef, useState } from 'react';
import { TbClipboardCopy, TbDownload } from 'react-icons/tb';
import Dropzone from '../../components/tool/Dropzone';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveText } from '../../tools/files';
import { MAX_SIDES, PRESETS, tracerOptions } from '../../tools/vector/presets';

const TOOL = tools.find((tool) => tool.id === 'image-to-svg');
const formatSize = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export default function ImageToSvg() {
  const { locale, t } = useI18n();
  const s = t.svg;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [source, setSource] = useState(null); // { bitmap, name, url }
  const [preset, setPreset] = useState('logo');
  const [settings, setSettings] = useState(PRESETS.logo);
  const [maxSide, setMaxSide] = useState(1000);
  const [result, setResult] = useState({ svg: '', error: null, busy: false });
  const [notice, setNotice] = useState(null);
  const job = useRef(0);
  const set = (key) => (value) => {
    setPreset('custom');
    setSettings((old) => ({ ...old, [key]: value }));
  };

  useEffect(() => () => source && URL.revokeObjectURL(source.url), [source]);

  useEffect(() => {
    if (!source) return undefined;
    const id = ++job.current;
    let worker;
    const timer = setTimeout(() => {
      const scale = Math.min(1, maxSide / Math.max(source.bitmap.width, source.bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(source.bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(source.bitmap.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(source.bitmap, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      worker = new Worker(new URL('../../tools/vector/worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (data.id !== id) return;
        setResult({ svg: data.svg ?? '', error: data.error ?? null, busy: false });
        worker.terminate();
      };
      worker.onerror = () => setResult({ svg: '', error: 'failed', busy: false });
      setResult((old) => ({ ...old, busy: true }));
      worker.postMessage({ id, image, options: tracerOptions(settings) });
    }, 350);
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [source, settings, maxSide]);

  async function pick(file) {
    try {
      const bitmap = await createImageBitmap(file);
      setSource({ bitmap, name: file.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(file) });
      setResult({ svg: '', error: null, busy: true });
    } catch {
      setResult({ svg: '', error: 'unreadable', busy: false });
    }
  }

  const svgUrl = useMemo(() => (result.svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}` : null), [result.svg]);
  const paths = result.svg ? (result.svg.match(/<path/g) ?? []).length : 0;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!source ? (
        <>
          <Dropzone onFile={pick} error={result.error ? s.errors[result.error] : undefined} />
          <p className="field-hint">{s.privacy}</p>
        </>
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main qc">
            <div className="svg-compare">
              <figure>
                <img src={source.url} alt={s.originalAlt} />
                <figcaption>{s.original}</figcaption>
              </figure>
              <figure aria-busy={result.busy}>
                {svgUrl ? <img src={svgUrl} alt={s.vectorAlt} /> : <div className="svg-wait">{result.error ? s.errors[result.error] ?? s.errors.failed : s.working}</div>}
                <figcaption>{result.busy && svgUrl ? s.working : s.vector}</figcaption>
              </figure>
            </div>
            {result.svg && <small className="field-hint">{s.info.replace('{size}', formatSize(new Blob([result.svg]).size)).replace('{paths}', paths)}</small>}
            <div className="tool-actions">
              <button type="button" className="contact-btn" disabled={!result.svg} onClick={() => saveText(result.svg, `${source.name}.svg`, 'image/svg+xml')}>
                <TbDownload aria-hidden="true" /> {s.download}
              </button>
              <button
                type="button"
                className="social-btn"
                disabled={!result.svg}
                onClick={async () => {
                  setNotice((await copyText(result.svg)) ? s.copied : t.textCommon.copyFailed);
                  setTimeout(() => setNotice(null), 2500);
                }}
              >
                <TbClipboardCopy aria-hidden="true" /> {s.copy}
              </button>
              <button type="button" className="social-btn" onClick={() => setSource(null)}>
                {s.another}
              </button>
            </div>
            {notice && (
              <small className="field-hint" role="status">
                {notice}
              </small>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.settings}</legend>
              <div className="field">
                <label htmlFor="svg-preset">{s.preset}</label>
                <select
                  id="svg-preset"
                  value={preset}
                  onChange={(event) => {
                    const id = event.target.value;
                    setPreset(id);
                    if (PRESETS[id]) setSettings(PRESETS[id]);
                  }}
                >
                  {Object.keys(PRESETS).map((id) => (
                    <option key={id} value={id}>
                      {s.presets[id]}
                    </option>
                  ))}
                  <option value="custom">{s.presets.custom}</option>
                </select>
              </div>
              <RangeField label={s.colors} value={settings.colors} min={2} max={64} onChange={set('colors')} />
              <RangeField label={s.precision} hint={s.precisionHint} value={settings.precision} min={0.1} max={5} step={0.1} onChange={set('precision')} />
              <RangeField label={s.specks} hint={s.specksHint} value={settings.specks} min={0} max={100} onChange={set('specks')} />
              <RangeField label={s.blur} value={settings.blur} min={0} max={20} onChange={set('blur')} />
              <div className="field">
                <label htmlFor="svg-max">{s.maxSide}</label>
                <select id="svg-max" value={maxSide} onChange={(event) => setMaxSide(Number(event.target.value))}>
                  {MAX_SIDES.map((px) => (
                    <option key={px} value={px}>
                      {px} px
                    </option>
                  ))}
                </select>
                <small className="field-hint">{s.maxSideHint}</small>
              </div>
            </fieldset>
            <p className="field-hint">{s.privacy}</p>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="tracer" how={s.how} faq={s.faq} />
    </section>
  );
}
