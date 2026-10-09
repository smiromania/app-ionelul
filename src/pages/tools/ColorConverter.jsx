import { useState } from 'react';
import { TbArrowsShuffle, TbClipboardCopy } from 'react-icons/tb';
import ColorField from '../../components/tool/ColorField';
import Swatches from '../../components/tool/Swatches';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { contrast, formats, fromOklch, harmonies, scale, toHex } from '../../tools/color';
import { copyText } from '../../tools/files';
import { randomInt } from '../../tools/password';

const TOOL = tools.find((tool) => tool.id === 'color-converter');
const START = { r: 114, g: 197, b: 6, a: 1 };
const WHITE = { r: 255, g: 255, b: 255, a: 1 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };

export default function ColorConverter() {
  const { locale, t } = useI18n();
  const s = t.colorConverter;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [color, setColor] = useState(START);
  const [notice, setNotice] = useState(null);
  const all = formats(color);
  const opaque = { ...color, a: 1 };
  const hex = toHex(opaque);

  const copy = async (value) => {
    setNotice((await copyText(value)) ? s.copied.replace('{value}', value) : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  };

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace bgr-workspace--controls-first">
        <div className="pdf-main">
          <div className="cv-preview qr-preview--checker">
            <div style={{ background: all.rgb }}>
              <span style={{ color: contrast(WHITE, color) >= contrast(BLACK, color) ? '#fff' : '#000' }}>{all.hex}</span>
            </div>
          </div>

          <div className="panel-group">
            <h2 className="panel-group__title">{s.formatsHeading}</h2>
            <dl className="cv-formats">
              {Object.entries(all).map(([key, value]) => (
                <div key={key} className="cv-format">
                  <dt>{key.toUpperCase()}</dt>
                  <dd>
                    <code>{value}</code>
                    <button type="button" className="icon-btn" title={t.textCommon.copy} onClick={() => copy(value)}>
                      <TbClipboardCopy aria-hidden="true" />
                      <span className="visually-hidden">{t.textCommon.copy}</span>
                    </button>
                  </dd>
                </div>
              ))}
            </dl>
            {notice && (
              <p className="field-hint" role="status">
                {notice}
              </p>
            )}
          </div>

          <div className="panel-group">
            <h2 className="panel-group__title">{s.scale}</h2>
            <Swatches colors={scale(opaque, 11)} onPick={setColor} title={s.scale} active={hex} />
            <h2 className="panel-group__title">{s.harmoniesHeading}</h2>
            {Object.entries(harmonies(opaque)).map(([key, colors]) => (
              <div key={key} className="cv-harmony">
                <span className="field-label">{s.harmonies[key]}</span>
                <Swatches colors={colors} onPick={setColor} title={s.harmonies[key]} active={hex} />
              </div>
            ))}
          </div>
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <ColorField id="cv-input" label={s.input} value={color} onChange={setColor} />
            <small className="field-hint">{s.inputHint}</small>
            <RangeField
              label={s.alpha}
              value={Math.round((color.a ?? 1) * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => setColor((c) => ({ ...c, a: v / 100 }))}
            />
            <button
              type="button"
              className="social-btn"
              onClick={() => setColor(fromOklch([0.45 + randomInt(40) / 100, 0.08 + randomInt(15) / 100, randomInt(360)]))}
            >
              <TbArrowsShuffle aria-hidden="true" /> {s.random}
            </button>
          </div>
          <div className="panel-group">
            <h2 className="panel-group__title">{s.contrastHeading}</h2>
            {[
              ['white', WHITE],
              ['black', BLACK],
            ].map(([key, bg]) => {
              const ratio = contrast(color, bg);
              return (
                <p key={key} className="cv-contrast" style={{ background: toHex(bg), color: all.rgb }}>
                  <span>{s.on[key]}</span>
                  <strong>
                    {ratio.toFixed(2)}:1 {ratio >= 4.5 ? '✓ AA' : ratio >= 3 ? '✓ AA large' : '✗'}
                  </strong>
                </p>
              );
            })}
          </div>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
