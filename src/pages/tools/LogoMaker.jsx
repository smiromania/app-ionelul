import { useMemo, useState } from 'react';
import { TbDownload } from 'react-icons/tb';
import HexColorField from '../../components/tool/HexColorField';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import { DEFAULT_LOGO, FONTS, LAYOUTS, PRESETS, SHAPES, buildLogo, logoPng } from '../../tools/logo/logo';

const TOOL = tools.find((tool) => tool.id === 'logo-maker');

export default function LogoMaker() {
  const { locale, t } = useI18n();
  const s = t.logoMaker;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [cfg, setCfg] = useState(DEFAULT_LOGO);
  const [transparent, setTransparent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const set = (key) => (value) => setCfg((current) => ({ ...current, [key]: value }));
  const [background, setBackground] = useState('#ffffff');

  const logo = useMemo(() => buildLogo({ ...cfg, background: transparent ? '' : background }), [cfg, transparent, background]);
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logo.svg)}`;
  const fileName = (cfg.name.trim() || 'logo').replace(/[^\p{L}\d.-]+/gu, '-').toLowerCase();

  async function downloadPng() {
    setBusy(true);
    setError(false);
    try {
      saveBlob(await logoPng(logo.svg, logo.width, logo.height, 2), `${fileName}.png`);
    } catch (pngError) {
      console.error(pngError);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <PreviewDock className={`logo-stage${transparent ? ' logo-stage--checks' : ''}`} style={transparent ? undefined : { background }}>
            <img src={src} alt={s.previewLabel} />
          </PreviewDock>
          <div className="tool-actions">
            <button type="button" className="contact-btn" onClick={downloadPng} disabled={busy}>
              <TbDownload aria-hidden="true" /> {s.downloadPng}
            </button>
            <button
              type="button"
              className="social-btn"
              onClick={() => saveBlob(new Blob([logo.svg], { type: 'image/svg+xml' }), `${fileName}.svg`)}
            >
              <TbDownload aria-hidden="true" /> {s.downloadSvg}
            </button>
          </div>
          {error && (
            <p className="form-status form-status--error" role="alert">
              {s.error}
            </p>
          )}
          <p className="field-hint">{s.svgNote}</p>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.text}</legend>
            <div className="field">
              <label htmlFor="lg-name">{s.name}</label>
              <input id="lg-name" value={cfg.name} onChange={(e) => set('name')(e.target.value)} autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="lg-tag">{s.tagline}</label>
              <input id="lg-tag" value={cfg.tagline} onChange={(e) => set('tagline')(e.target.value)} autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="lg-font">{s.font}</label>
              <select id="lg-font" value={cfg.font} onChange={(e) => set('font')(e.target.value)}>
                {Object.keys(FONTS).map((key) => (
                  <option key={key} value={key}>
                    {s.fonts[key]}
                  </option>
                ))}
              </select>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={cfg.bold} onChange={(e) => set('bold')(e.target.checked)} />
              {s.bold}
            </label>
            <RangeField label={s.spacing} value={cfg.spacing} min={-5} max={30} onChange={set('spacing')} />
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.symbol}</legend>
            <div className="cc-buttons cc-buttons--wide">
              {LAYOUTS.map((key) => (
                <button key={key} type="button" className={`cc-btn${cfg.layout === key ? ' active' : ''}`} onClick={() => set('layout')(key)}>
                  {s.layouts[key]}
                </button>
              ))}
            </div>
            <div className="field">
              <label htmlFor="lg-shape">{s.shape}</label>
              <select id="lg-shape" value={cfg.shapeKind} onChange={(e) => set('shapeKind')(e.target.value)}>
                {SHAPES.map((key) => (
                  <option key={key} value={key}>
                    {s.shapes[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lg-mark">{s.mark}</label>
              <input id="lg-mark" value={cfg.letters} maxLength={3} onChange={(e) => set('letters')(e.target.value)} placeholder={s.markPlaceholder} autoComplete="off" />
            </div>
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.colors}</legend>
            <div className="cc-buttons cc-buttons--wide">
              {Object.keys(PRESETS).map((key) => (
                <button key={key} type="button" className="cc-btn" onClick={() => setCfg((current) => ({ ...current, ...PRESETS[key] }))}>
                  {s.presets[key]}
                </button>
              ))}
            </div>
            <HexColorField id="lg-shape-color" label={s.shapeColor} value={cfg.shape} onChange={set('shape')} />
            <label className="check-field">
              <input type="checkbox" checked={cfg.gradient} onChange={(e) => set('gradient')(e.target.checked)} />
              {s.gradient}
            </label>
            {cfg.gradient && <HexColorField id="lg-shape2" label={s.shapeColor2} value={cfg.shape2} onChange={set('shape2')} />}
            <HexColorField id="lg-mark-color" label={s.markColor} value={cfg.markColor} onChange={set('markColor')} />
            <HexColorField id="lg-text-color" label={s.textColor} value={cfg.textColor} onChange={set('textColor')} />
            <HexColorField id="lg-tag-color" label={s.taglineColor} value={cfg.taglineColor} onChange={set('taglineColor')} />
            <label className="check-field">
              <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
              {s.transparent}
            </label>
            {!transparent && <HexColorField id="lg-bg" label={s.background} value={background} onChange={setBackground} />}
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
