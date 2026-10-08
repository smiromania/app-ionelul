import { useState } from 'react';
import { TbArrowsExchange, TbCircleCheck, TbCircleX } from 'react-icons/tb';
import ColorField from '../../components/tool/ColorField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { contrast, fixContrast, formats, over, simulate, toHex } from '../../tools/color';

const TOOL = tools.find((tool) => tool.id === 'contrast-checker');

/** WCAG 2.2 success criteria 1.4.3 (AA), 1.4.6 (AAA) and 1.4.11 (non-text). */
const CRITERIA = [
  { id: 'aaNormal', min: 4.5 },
  { id: 'aaLarge', min: 3 },
  { id: 'aaaNormal', min: 7 },
  { id: 'aaaLarge', min: 4.5 },
  { id: 'ui', min: 3 },
];
const VISION = ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'];

export default function ContrastChecker() {
  const { locale, t } = useI18n();
  const s = t.contrastChecker;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [fg, setFg] = useState({ r: 114, g: 197, b: 6, a: 1 });
  const [bg, setBg] = useState({ r: 255, g: 255, b: 255, a: 1 });
  // A translucent background is shown over white.
  const solidBg = over(bg, { r: 255, g: 255, b: 255, a: 1 });
  const ratio = contrast(fg, solidBg);
  const fgCss = formats(fg).rgb;
  const bgCss = toHex(solidBg);

  const suggestions = [4.5, 7]
    .filter((target) => ratio < target)
    .map((target) => ({ target, text: fixContrast(over(fg, solidBg), solidBg, target), back: fixContrast(solidBg, over(fg, solidBg), target) }));

  const verdict = ratio >= 7 ? 'excellent' : ratio >= 4.5 ? 'good' : ratio >= 3 ? 'large' : 'poor';

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace bgr-workspace--controls-first">
        <div className="pdf-main">
          <div className="cc-preview" style={{ background: bgCss, color: fgCss }}>
            <p className="cc-preview__large">{s.preview.large}</p>
            <p>{s.preview.body}</p>
            <p className="cc-preview__small">{s.preview.small}</p>
            <span className="cc-preview__button" style={{ borderColor: fgCss }}>
              {s.preview.button}
            </span>
          </div>

          <div className="panel-group">
            <div className="cc-ratio">
              <strong>{ratio.toFixed(2)}:1</strong>
              <span className={`cc-verdict cc-verdict--${verdict}`}>{s.verdicts[verdict]}</span>
            </div>
            <ul className="cc-criteria">
              {CRITERIA.map((c) => {
                const ok = ratio >= c.min;
                return (
                  <li key={c.id} className={ok ? 'ok' : 'fail'}>
                    {ok ? <TbCircleCheck aria-hidden="true" /> : <TbCircleX aria-hidden="true" />}
                    <span>{s.criteria[c.id]}</span>
                    <span className="cc-min">
                      {c.min}:1 · {ok ? s.pass : s.fail}
                    </span>
                  </li>
                );
              })}
            </ul>
            <small className="field-hint">{s.largeHint}</small>
          </div>

          {suggestions.length > 0 && (
            <div className="panel-group">
              <h2 className="panel-group__title">{s.suggestions}</h2>
              {suggestions.map(({ target, text, back }) => (
                <div key={target} className="cc-suggest">
                  <span className="field-label">{s.reach.replace('{n}', target)}</span>
                  <div className="tool-actions">
                    {text && (
                      <button type="button" className="social-btn cc-suggest__btn" onClick={() => setFg(text)}>
                        <span className="cc-chip" style={{ background: bgCss, color: toHex(text) }}>
                          Aa
                        </span>
                        {s.useText.replace('{hex}', toHex(text))}
                      </button>
                    )}
                    {back && (
                      <button type="button" className="social-btn cc-suggest__btn" onClick={() => setBg(back)}>
                        <span className="cc-chip" style={{ background: toHex(back), color: fgCss }}>
                          Aa
                        </span>
                        {s.useBackground.replace('{hex}', toHex(back))}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="panel-group">
            <h2 className="panel-group__title">{s.vision.heading}</h2>
            <div className="cc-vision">
              {VISION.map((type) => {
                const f = simulate(over(fg, solidBg), type);
                const b = simulate(solidBg, type);
                return (
                  <div key={type} className="cc-vision__card" style={{ background: toHex(b), color: toHex(f) }}>
                    <strong>{s.vision[type]}</strong>
                    <span>
                      {contrast(f, b).toFixed(2)}:1 · {s.preview.sample}
                    </span>
                  </div>
                );
              })}
            </div>
            <small className="field-hint">{s.vision.hint}</small>
          </div>
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <ColorField id="cc-fg" label={s.text} value={fg} onChange={setFg} />
            <button
              type="button"
              className="social-btn"
              onClick={() => {
                setFg(bg);
                setBg(fg);
              }}
            >
              <TbArrowsExchange aria-hidden="true" /> {s.swap}
            </button>
            <ColorField id="cc-bg" label={s.background} value={bg} onChange={setBg} />
          </div>
          <p className="field-hint">{s.about}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
