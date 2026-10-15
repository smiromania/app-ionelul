import { useMemo, useState } from 'react';
import { TbClipboardCopy, TbDownload, TbPhotoPlus } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { CONVERTED_ACCEPT, toBrowserImage } from '../../components/tool/browserImage';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { contrast, extractPalette, formats, toHex, toOklch } from '../../tools/color';
import { copyText, saveBlob, saveText } from '../../tools/files';

const TOOL = tools.find((tool) => tool.id === 'color-palette');
const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp', 'image/svg+xml', ...CONVERTED_ACCEPT].join(',');
/** The palette is computed on a copy at most this large: plenty for colour statistics. */
const ANALYSIS_MAX = 400;
const WHITE = { r: 255, g: 255, b: 255, a: 1 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const EXPORTS = ['css', 'scss', 'tailwind', 'json', 'hex'];

function gradientCss({ type, angle }, hexes) {
  const stops = hexes.join(', ');
  return type === 'radial' ? `radial-gradient(circle, ${stops})` : `linear-gradient(${angle}deg, ${stops})`;
}

/** The same gradient the CSS describes, painted on a canvas for the PNG download. */
function paintGradient(ctx, { type, angle }, hexes, width, height) {
  let fill;
  if (type === 'radial') {
    fill = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2);
  } else {
    const a = (angle * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const half = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
    fill = ctx.createLinearGradient(width / 2 - dx * half, height / 2 - dy * half, width / 2 + dx * half, height / 2 + dy * half);
  }
  hexes.forEach((hex, i) => fill.addColorStop(hexes.length === 1 ? 0 : i / (hexes.length - 1), hex));
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, width, height);
}

function exportText(kind, colors) {
  const hexes = colors.map((c) => toHex(c.color));
  if (kind === 'css') return `:root {\n${hexes.map((h, i) => `  --color-${i + 1}: ${h};`).join('\n')}\n}\n`;
  if (kind === 'scss') return hexes.map((h, i) => `$color-${i + 1}: ${h};`).join('\n') + '\n';
  if (kind === 'tailwind') return `colors: {\n  palette: {\n${hexes.map((h, i) => `    ${(i + 1) * 100}: '${h}',`).join('\n')}\n  },\n},\n`;
  if (kind === 'json') return JSON.stringify(colors.map((c) => ({ hex: toHex(c.color), rgb: formats(c.color).rgb, share: Math.round(c.share * 1000) / 10 })), null, 2);
  return hexes.join('\n');
}

export default function ColorPalette() {
  const { locale, t } = useI18n();
  const s = t.colorPalette;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [image, setImage] = useState(null); // { url, data: ImageData, name }
  const [count, setCount] = useState(6);
  const [sort, setSort] = useState('share');
  const [kind, setKind] = useState('css');
  const [gradient, setGradient] = useState({ type: 'linear', angle: 135 });
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  async function load([original]) {
    setError(null);
    setBusy(true);
    try {
      const file = await toBrowserImage(original);
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, ANALYSIS_MAX / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      setImage((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { url: URL.createObjectURL(file), name: file.name, data: ctx.getImageData(0, 0, canvas.width, canvas.height) };
      });
      setPicked(null);
    } catch (e) {
      console.error(e);
      setError(s.readError);
    } finally {
      setBusy(false);
    }
  }

  const palette = useMemo(() => (image ? extractPalette(image.data, count) : []), [image, count]);
  const sorted = useMemo(() => {
    const list = [...palette];
    if (sort === 'hue') list.sort((a, b) => toOklch(a.color)[2] - toOklch(b.color)[2]);
    if (sort === 'light') list.sort((a, b) => toOklch(b.color)[0] - toOklch(a.color)[0]);
    return list;
  }, [palette, sort]);

  function pick(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const { data, width, height } = image.data;
    const x = Math.min(width - 1, Math.floor(((event.clientX - rect.left) / rect.width) * width));
    const y = Math.min(height - 1, Math.floor(((event.clientY - rect.top) / rect.height) * height));
    const o = (y * width + x) * 4;
    setPicked({ r: data[o], g: data[o + 1], b: data[o + 2], a: 1 });
  }

  const copy = async (value) => {
    setNotice((await copyText(value)) ? s.copied.replace('{value}', value.length > 40 ? s.exportCopied : value) : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  };

  function downloadPng() {
    const canvas = document.createElement('canvas');
    const w = 200;
    canvas.width = w * sorted.length;
    canvas.height = 260;
    const ctx = canvas.getContext('2d');
    ctx.font = '600 22px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    sorted.forEach((entry, i) => {
      ctx.fillStyle = toHex(entry.color);
      ctx.fillRect(i * w, 0, w, canvas.height);
      ctx.fillStyle = contrast(BLACK, entry.color) > contrast(WHITE, entry.color) ? '#000' : '#fff';
      ctx.fillText(toHex(entry.color).toUpperCase(), i * w + w / 2, canvas.height - 28);
    });
    canvas.toBlob((blob) => blob && saveBlob(blob, 'palette.png'), 'image/png');
  }

  function downloadGradient() {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    paintGradient(canvas.getContext('2d'), gradient, sorted.map((entry) => toHex(entry.color)), canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && saveBlob(blob, 'gradient.png'), 'image/png');
  }

  const code = exportText(kind, sorted);
  const gradientValue = gradientCss(gradient, sorted.map((entry) => toHex(entry.color)));

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!image ? (
        <FileDrop
          onFiles={load}
          accept={ACCEPT}
          icon={TbPhotoPlus}
          title={t.tool.drop.title}
          hint={t.tool.drop.hint}
          formats={t.tool.drop.formats}
          busyLabel={busy ? s.reading : undefined}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            <div className="cp-image">
              <img src={image.url} alt={image.name} onClick={pick} title={s.pickHint} />
            </div>
            <p className="field-hint">{s.pickHint}</p>
            {picked && (
              <div className="cp-picked">
                <span className="cp-picked__swatch" style={{ background: toHex(picked) }} />
                <code>{toHex(picked)}</code>
                <code>{formats(picked).rgb}</code>
                <button type="button" className="icon-btn" title={t.textCommon.copy} onClick={() => copy(toHex(picked))}>
                  <TbClipboardCopy aria-hidden="true" />
                  <span className="visually-hidden">{t.textCommon.copy}</span>
                </button>
              </div>
            )}

            <div className="cp-palette" role="list">
              {sorted.map((entry) => {
                const hex = toHex(entry.color);
                return (
                  <button
                    key={hex}
                    type="button"
                    role="listitem"
                    className="cp-swatch"
                    style={{ background: hex, color: contrast(BLACK, entry.color) > contrast(WHITE, entry.color) ? '#000' : '#fff', flexGrow: Math.max(0.6, entry.share * 10) }}
                    title={s.copyHint}
                    onClick={() => copy(hex)}
                  >
                    <strong>{hex}</strong>
                    <span>{Math.round(entry.share * 100)}%</span>
                  </button>
                );
              })}
            </div>

            <div className="panel-group">
              <div className="segmented segmented--wrap" role="radiogroup" aria-label={s.exportLabel} style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
                {EXPORTS.map((id) => (
                  <label key={id} className={kind === id ? 'active' : ''}>
                    <input type="radio" name="cp-export" className="visually-hidden" checked={kind === id} onChange={() => setKind(id)} />
                    {s.exports[id]}
                  </label>
                ))}
              </div>
              <pre className="scan-raw cp-code">{code}</pre>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => copy(code)}>
                  <TbClipboardCopy aria-hidden="true" /> {t.textCommon.copy}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  onClick={() => saveText(code, `palette.${{ css: 'css', scss: 'scss', tailwind: 'js', json: 'json', hex: 'txt' }[kind]}`)}
                >
                  <TbDownload aria-hidden="true" /> {s.downloadFile}
                </button>
                <button type="button" className="social-btn" onClick={downloadPng}>
                  <TbDownload aria-hidden="true" /> {s.downloadPng}
                </button>
              </div>
            </div>
            <div className="panel-group">
              <h2 className="panel-group__title">{s.gradient.heading}</h2>
              <div className="cp-gradient" style={{ background: gradientValue }} role="img" aria-label={s.gradient.heading} />
              <div className="field-row field-row--tight">
                <div className="field">
                  <label htmlFor="cp-gradient-type">{s.gradient.type}</label>
                  <select
                    id="cp-gradient-type"
                    value={gradient.type}
                    onChange={(e) => setGradient((current) => ({ ...current, type: e.target.value }))}
                  >
                    {['linear', 'radial'].map((id) => (
                      <option key={id} value={id}>
                        {s.gradient[id]}
                      </option>
                    ))}
                  </select>
                </div>
                {gradient.type === 'linear' && (
                  <RangeField
                    label={s.gradient.angle}
                    value={gradient.angle}
                    min={0}
                    max={360}
                    step={15}
                    unit="°"
                    onChange={(angle) => setGradient((current) => ({ ...current, angle }))}
                  />
                )}
              </div>
              <pre className="scan-raw cp-code">{`background: ${gradientValue};`}</pre>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => copy(`background: ${gradientValue};`)}>
                  <TbClipboardCopy aria-hidden="true" /> {t.textCommon.copy}
                </button>
                <button type="button" className="social-btn" onClick={downloadGradient}>
                  <TbDownload aria-hidden="true" /> {s.gradient.download}
                </button>
              </div>
            </div>
            {notice && (
              <p className="field-hint" role="status">
                {notice}
              </p>
            )}
          </div>

          <aside className="bgr-panel">
            <div className="panel-group">
              <RangeField label={s.count} value={count} min={2} max={16} onChange={setCount} />
              <div className="field">
                <label htmlFor="cp-sort">{s.sort}</label>
                <select id="cp-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
                  {['share', 'hue', 'light'].map((id) => (
                    <option key={id} value={id}>
                      {s.sorts[id]}
                    </option>
                  ))}
                </select>
              </div>
              <label className="social-btn">
                <TbPhotoPlus aria-hidden="true" /> {s.another}
                <input
                  type="file"
                  accept={ACCEPT}
                  className="visually-hidden"
                  onChange={(e) => {
                    if (e.target.files[0]) load([e.target.files[0]]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <p className="field-hint">{s.privacy}</p>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="heic" how={s.how} faq={s.faq} />
    </section>
  );
}
