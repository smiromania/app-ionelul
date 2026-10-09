import { useEffect, useRef, useState } from 'react';
import { TbDownload, TbClipboardCopy } from 'react-icons/tb';
import Dropzone from '../../components/tool/Dropzone';
import HexColorField from '../../components/tool/HexColorField';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText, saveBlob } from '../../tools/files';
import { DEFAULTS, SIZES, SNIPPET, buildPack, drawIcon, renderBlob } from '../../tools/favicon/favicon';

const TOOL = tools.find((tool) => tool.id === 'favicon-generator');
const SHOWN = [16, 32, 48, 180, 192, 512];

function Preview({ size, opts, bitmap, label }) {
  const ref = useRef(null);
  useEffect(() => {
    drawIcon(ref.current.getContext('2d'), size, opts, bitmap);
  }, [size, opts, bitmap]);
  return (
    <figure className="fav-preview">
      <canvas ref={ref} width={size} height={size} style={{ width: Math.min(size, 96), height: Math.min(size, 96) }} role="img" aria-label={label} />
      <figcaption>
        {size}×{size}
      </figcaption>
    </figure>
  );
}

export default function FaviconGenerator() {
  const { locale, t } = useI18n();
  const s = t.favicon;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [opts, setOpts] = useState(DEFAULTS);
  const [bitmap, setBitmap] = useState(null);
  const [fileName, setFileName] = useState('');
  const [appName, setAppName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const set = (key) => (value) => setOpts((o) => ({ ...o, [key]: value }));

  async function pick(file) {
    setError(null);
    try {
      setBitmap(await createImageBitmap(file));
      setFileName(file.name);
      setOpts((o) => ({ ...o, mode: 'image' }));
    } catch {
      setError(s.unreadable);
    }
  }

  async function download() {
    setBusy(true);
    try {
      const { zipSync } = await import('fflate');
      saveBlob(new Blob([zipSync(await buildPack(opts, bitmap, appName))], { type: 'application/zip' }), 'favicons.zip');
    } catch (failure) {
      console.error(failure);
      setError(s.failed);
    } finally {
      setBusy(false);
    }
  }

  const usable = opts.mode === 'text' ? Boolean(opts.text) : Boolean(bitmap);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="panel-group">
            <h2 className="panel-group__title">{s.previews}</h2>
            <div className="fav-previews">
              {SHOWN.map((size) => (
                <Preview key={size} size={size} opts={opts} bitmap={bitmap} label={s.previewLabel.replace('{size}', size)} />
              ))}
            </div>
            <div className="tool-actions">
              <button type="button" className="contact-btn" disabled={!usable || busy} onClick={download}>
                <TbDownload aria-hidden="true" /> {busy ? s.working : s.download}
              </button>
              {SIZES.filter((item) => item.size >= 180).map(({ size, name }) => (
                <button
                  key={size}
                  type="button"
                  className="social-btn"
                  disabled={!usable}
                  onClick={async () => saveBlob(await renderBlob(size, opts, bitmap), name)}
                >
                  <TbDownload aria-hidden="true" /> PNG {size}
                </button>
              ))}
            </div>
            {error && (
              <p className="field-hint rx-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="panel-group">
            <h2 className="panel-group__title">{s.snippetTitle}</h2>
            <pre className="rx-highlight">{SNIPPET}</pre>
            <div className="tool-actions">
              <button
                type="button"
                className="social-btn"
                onClick={async () => {
                  setNotice((await copyText(SNIPPET)) ? s.copied : t.textCommon.copyFailed);
                  setTimeout(() => setNotice(null), 2500);
                }}
              >
                <TbClipboardCopy aria-hidden="true" /> {s.copySnippet}
              </button>
            </div>
            <small className="field-hint">{s.snippetHint}</small>
            {notice && (
              <small className="field-hint" role="status">
                {notice}
              </small>
            )}
          </div>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.source}</legend>
            <div className="segmented scan-modes" role="tablist" aria-label={s.source} style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {['text', 'image'].map((id) => (
                <button key={id} type="button" role="tab" aria-selected={opts.mode === id} className={opts.mode === id ? 'active' : ''} onClick={() => set('mode')(id)}>
                  {s.modes[id]}
                </button>
              ))}
            </div>
            {opts.mode === 'text' ? (
              <>
                <div className="field">
                  <label htmlFor="fav-text">{s.text}</label>
                  <input id="fav-text" value={opts.text} maxLength={3} onChange={(event) => set('text')(event.target.value)} autoComplete="off" />
                  <small className="field-hint">{s.textHint}</small>
                </div>
                <HexColorField id="fav-text-color" label={s.textColor} value={opts.textColor} onChange={set('textColor')} />
              </>
            ) : (
              <>
                <Dropzone onFile={pick} />
                {fileName && <small className="field-hint">{fileName}</small>}
              </>
            )}
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.style}</legend>
            <div className="field">
              <label htmlFor="fav-shape">{s.shape}</label>
              <select id="fav-shape" value={opts.shape} onChange={(event) => set('shape')(event.target.value)}>
                {['square', 'rounded', 'circle'].map((id) => (
                  <option key={id} value={id}>
                    {s.shapes[id]}
                  </option>
                ))}
              </select>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={opts.transparent} onChange={(event) => set('transparent')(event.target.checked)} />
              {s.transparent}
            </label>
            {!opts.transparent && <HexColorField id="fav-bg" label={s.background} value={opts.bg} onChange={set('bg')} />}
            <RangeField label={s.padding} value={opts.padding} min={0} max={30} unit="%" onChange={set('padding')} />
            <div className="field">
              <label htmlFor="fav-name">{s.appName}</label>
              <input id="fav-name" value={appName} onChange={(event) => setAppName(event.target.value)} autoComplete="off" />
              <small className="field-hint">{s.appNameHint}</small>
            </div>
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
