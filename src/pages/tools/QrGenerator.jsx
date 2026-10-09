import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TbAddressBook,
  TbAlertTriangle,
  TbAlignLeft,
  TbCalendarEvent,
  TbCircleCheck,
  TbClipboardCopy,
  TbDownload,
  TbEye,
  TbEyeOff,
  TbLink,
  TbMail,
  TbMapPin,
  TbMessage,
  TbPhone,
  TbPhotoPlus,
  TbTrash,
  TbWifi,
} from 'react-icons/tb';
import RangeField from '../../components/tool/RangeField';
import ToolHeader from '../../components/tool/ToolHeader';
import RelatedTools from '../../components/RelatedTools';
import useImageFiles, { IMAGE_ACCEPT } from '../../components/tool/useImageFiles';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { CONTENT_TYPES, DEFAULT_FIELDS, buildPayload } from '../../tools/qr/payload';
import {
  DOT_STYLES,
  EC_RECOVERY,
  EYE_DOT_STYLES,
  EYE_FRAME_STYLES,
  contrastRatio,
  luminance,
  makeMatrix,
  renderSvg,
  svgToCanvas,
} from '../../tools/qr/render';

const TOOL = tools.find((tool) => tool.id === 'qr-generator');

const TYPE_ICONS = {
  url: TbLink,
  text: TbAlignLeft,
  wifi: TbWifi,
  email: TbMail,
  phone: TbPhone,
  sms: TbMessage,
  vcard: TbAddressBook,
  location: TbMapPin,
  event: TbCalendarEvent,
};

/** Shown (faded) until there is real content, so styling can start right away. */
const SAMPLE = 'https://app.ionelul.com';

const PRESETS = [
  { id: 'classic', colors: { type: 'solid', color1: '#000000', color2: '#000000' }, background: '#ffffff' },
  { id: 'forest', colors: { type: 'solid', color1: '#244d06', color2: '#244d06' }, background: '#f3fae6' },
  { id: 'ocean', colors: { type: 'linear', color1: '#0b3d91', color2: '#0087a8', rotation: 45 }, background: '#ffffff' },
  { id: 'sunset', colors: { type: 'linear', color1: '#a3152a', color2: '#d45a00', rotation: 45 }, background: '#fff8f0' },
  { id: 'berry', colors: { type: 'radial', color1: '#c2185b', color2: '#4a148c' }, background: '#ffffff' },
  { id: 'graphite', colors: { type: 'solid', color1: '#2b2f33', color2: '#2b2f33' }, background: '#eef0f2' },
];

const FORMATS = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
  svg: { mime: 'image/svg+xml', ext: 'svg' },
};
const SIZES = [256, 512, 1024, 2048, 4096];
/** Logos are downscaled to this before embedding, to keep the SVG light. */
const LOGO_MAX = 512;
/**
 * The scan check decodes at a few sizes, like a camera at different
 * distances. Decoders are picky about resolution in different ways (jsQR
 * misses dotted codes at 1200 px that it reads at 600 px, and ZXing reads at
 * every size), so one size alone gives false alarms.
 */
const SCAN_CHECK_SIZES = [480, 720];

/** Form fields per content type. `half` puts two fields on one row. */
const FIELDS = {
  url: [{ key: 'url', type: 'url', placeholder: 'urlPlaceholder' }],
  text: [{ key: 'text', kind: 'textarea' }],
  wifi: [
    { key: 'ssid' },
    { key: 'security', kind: 'select', options: ['WPA', 'WEP', 'nopass'] },
    { key: 'password', kind: 'password', hideWhen: (f) => f.security === 'nopass' },
    { key: 'hidden', kind: 'checkbox' },
  ],
  email: [{ key: 'to', label: 'to', type: 'email' }, { key: 'subject' }, { key: 'body', kind: 'textarea' }],
  phone: [{ key: 'phone', type: 'tel' }],
  sms: [{ key: 'phone', type: 'tel' }, { key: 'message', kind: 'textarea' }],
  vcard: [
    { key: 'firstName', half: true },
    { key: 'lastName', half: true },
    { key: 'phone', type: 'tel', half: true },
    { key: 'email', type: 'email', half: true },
    { key: 'company', half: true },
    { key: 'title', half: true },
    { key: 'website', type: 'url' },
    { key: 'street' },
    { key: 'city', half: true },
    { key: 'zip', half: true },
    { key: 'country' },
  ],
  location: [
    { key: 'lat', type: 'number', half: true },
    { key: 'lng', type: 'number', half: true },
  ],
  event: [
    { key: 'title', label: 'eventTitle' },
    { key: 'start', type: 'datetime-local', half: true },
    { key: 'end', type: 'datetime-local', half: true },
    { key: 'location' },
    { key: 'description', kind: 'textarea' },
  ],
};

function readLogo(file) {
  return createImageBitmap(file).then((bitmap) => {
    const scale = Math.min(1, LOGO_MAX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return { href: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  });
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), mime, quality);
  });
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Segmented control shared by the style pickers. */
function Segmented({ name, label, value, options, onChange }) {
  return (
    <div className="field">
      <span className="field-label" id={`${name}-label`}>
        {label}
      </span>
      <div className="segmented segmented--wrap" role="radiogroup" aria-labelledby={`${name}-label`}>
        {options.map(([optionValue, optionLabel]) => (
          <label key={optionValue} className={value === optionValue ? 'active' : ''}>
            <input
              type="radio"
              name={name}
              value={optionValue}
              checked={value === optionValue}
              onChange={() => onChange(optionValue)}
              className="visually-hidden"
            />
            {optionLabel}
          </label>
        ))}
      </div>
    </div>
  );
}

export default function QrGenerator() {
  const { locale, t, to } = useI18n();
  const q = t.qr;
  useSeo({
    locale,
    ...pageMeta(locale, TOOL.id),
    basePath: TOOL.path,
    jsonLd: pageJsonLd(locale, TOOL.id),
  });

  const [type, setType] = useState('url');
  const [fields, setFields] = useState(DEFAULT_FIELDS);
  const [showPassword, setShowPassword] = useState(false);
  const [design, setDesign] = useState({
    dotStyle: 'square',
    eyeFrameStyle: 'square',
    eyeDotStyle: 'square',
    colors: { type: 'solid', color1: '#000000', color2: '#2b6cb0', rotation: 45 },
    eyeColorOn: false,
    eyeColor: '#000000',
    background: '#ffffff',
    transparent: false,
    margin: 4,
    level: 'M',
  });
  const [logo, setLogo] = useState(null); // { href, width, height, size, clear }
  const [levelRaised, setLevelRaised] = useState(false);
  const [frame, setFrame] = useState({ enabled: false, text: q.frame.default, color: '#000000', textColor: '#ffffff' });
  const [output, setOutput] = useState({ format: 'png', size: 1024 });
  const [scan, setScan] = useState(null); // null | 'checking' | 'ok' | 'fail'
  const [notice, setNotice] = useState(null);

  const payload = buildPayload(type, fields[type]);
  const empty = !payload;
  const encoded = empty ? SAMPLE : payload;

  const setField = (key) => (value) =>
    setFields((current) => ({ ...current, [type]: { ...current[type], [key]: value } }));
  const setDesignKey = (key) => (value) => setDesign((current) => ({ ...current, [key]: value }));
  const setColor = (key) => (value) =>
    setDesign((current) => ({ ...current, colors: { ...current.colors, [key]: value } }));

  const { matrix, tooLong } = useMemo(() => {
    try {
      return { matrix: makeMatrix(encoded, design.level), tooLong: false };
    } catch {
      return { matrix: null, tooLong: true };
    }
  }, [encoded, design.level]);

  const background = design.transparent ? 'transparent' : design.background;
  const svg = useMemo(() => {
    if (!matrix) return null;
    return renderSvg(matrix, {
      margin: design.margin,
      dotStyle: design.dotStyle,
      eyeFrameStyle: design.eyeFrameStyle,
      eyeDotStyle: design.eyeDotStyle,
      colors: design.colors,
      eyeColor: design.eyeColorOn ? design.eyeColor : null,
      background,
      logo,
      frame: frame.enabled ? frame : null,
    });
  }, [matrix, design, background, logo, frame]);

  const previewSrc = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;

  // Decode the rendered design with jsQR, so styling that breaks scanning is
  // caught before anyone prints it. Debounced: sliders fire many renders.
  useEffect(() => {
    if (!svg || empty) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setScan('checking');
      try {
        const { default: jsQR } = await import('jsqr');
        const expected = new TextEncoder().encode(payload);
        let matches = false;
        for (const size of SCAN_CHECK_SIZES) {
          // Transparent pixels read as black, so check against white.
          const canvas = await svgToCanvas(svg, size, design.transparent ? '#ffffff' : null);
          const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          const result = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
          matches =
            Boolean(result) &&
            (result.data === payload ||
              (result.binaryData.length === expected.length && result.binaryData.every((b, i) => b === expected[i])));
          if (matches || cancelled) break;
        }
        if (!cancelled) setScan(matches ? 'ok' : 'fail');
      } catch {
        if (!cancelled) setScan('fail');
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [svg, empty, payload, design.transparent]);

  const imageFiles = useImageFiles(async (file) => {
    const image = await readLogo(file);
    setLogo((current) => ({ size: current?.size ?? 0.22, clear: current?.clear ?? true, ...image }));
    if (design.level === 'L' || design.level === 'M') {
      setDesign((current) => ({ ...current, level: 'H' }));
      setLevelRaised(true);
    }
  });

  const warnings = [];
  const bgForContrast = design.transparent ? '#ffffff' : design.background;
  const fgColors = design.colors.type === 'solid' ? [design.colors.color1] : [design.colors.color1, design.colors.color2];
  if (fgColors.some((color) => contrastRatio(color, bgForContrast) < 3)) warnings.push(q.warnings.contrast);
  if (fgColors.every((color) => luminance(color) > luminance(bgForContrast))) warnings.push(q.warnings.inverted);
  if (logo) {
    const ratio = logo.width / logo.height;
    const area = logo.size ** 2 * (ratio >= 1 ? 1 / ratio : ratio);
    if (area > EC_RECOVERY[design.level] * 0.7) warnings.push(q.warnings.logo);
  }
  if (design.margin < 2) warnings.push(q.warnings.margin);

  async function exportBlob() {
    const format = FORMATS[output.format];
    if (output.format === 'svg') return new Blob([svg], { type: format.mime });
    const fill = output.format === 'jpeg' && design.transparent ? '#ffffff' : null;
    const canvas = await svgToCanvas(svg, output.size, fill);
    return canvasToBlob(canvas, format.mime, output.format === 'png' ? undefined : 0.95);
  }

  async function download() {
    saveBlob(await exportBlob(), `qr-${type}.${FORMATS[output.format].ext}`);
  }

  async function copy() {
    try {
      const canvas = await svgToCanvas(svg, output.size, null);
      const blob = await canvasToBlob(canvas, 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setNotice(q.export.copied);
    } catch {
      setNotice(q.export.copyFailed);
    }
    setTimeout(() => setNotice(null), 3000);
  }

  function renderField(spec) {
    const f = fields[type];
    if (spec.hideWhen?.(f)) return null;
    const id = `qr-${type}-${spec.key}`;
    const label = q.content[spec.label ?? spec.key];
    if (spec.kind === 'checkbox') {
      return (
        <label key={spec.key} className="check-field">
          <input type="checkbox" checked={f[spec.key]} onChange={(e) => setField(spec.key)(e.target.checked)} />
          {label}
        </label>
      );
    }
    return (
      <div key={spec.key} className={`field${spec.half ? ' field--half' : ''}`}>
        <label htmlFor={id}>{label}</label>
        {spec.kind === 'textarea' ? (
          <textarea id={id} rows={4} value={f[spec.key]} onChange={(e) => setField(spec.key)(e.target.value)} />
        ) : spec.kind === 'select' ? (
          <select id={id} value={f[spec.key]} onChange={(e) => setField(spec.key)(e.target.value)}>
            {spec.options.map((option) => (
              <option key={option} value={option}>
                {q.content[option.toLowerCase()]}
              </option>
            ))}
          </select>
        ) : spec.kind === 'password' ? (
          <div className="input-with-button">
            <input
              id={id}
              type={showPassword ? 'text' : 'password'}
              autoComplete="off"
              value={f[spec.key]}
              onChange={(e) => setField(spec.key)(e.target.value)}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowPassword((v) => !v)}
              title={showPassword ? q.content.hidePassword : q.content.showPassword}
            >
              {showPassword ? <TbEyeOff aria-hidden="true" /> : <TbEye aria-hidden="true" />}
              <span className="visually-hidden">{showPassword ? q.content.hidePassword : q.content.showPassword}</span>
            </button>
          </div>
        ) : (
          <input
            id={id}
            type={spec.type ?? 'text'}
            step={spec.type === 'number' ? 'any' : undefined}
            placeholder={spec.placeholder ? q.content[spec.placeholder] : undefined}
            value={f[spec.key]}
            onChange={(e) => setField(spec.key)(e.target.value)}
          />
        )}
      </div>
    );
  }

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={q.lead} />

      <div className="qr-workspace">
        <div className="qr-options">
          <fieldset className="panel-group">
            <legend>{q.content.heading}</legend>
            <div className="pdf-tools-grid qr-types">
              {CONTENT_TYPES.map((id) => {
                const Icon = TYPE_ICONS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className={`pdf-tool-btn${type === id ? ' active' : ''}`}
                    aria-pressed={type === id}
                    onClick={() => setType(id)}
                  >
                    <Icon aria-hidden="true" />
                    <span>{q.content.types[id]}</span>
                  </button>
                );
              })}
            </div>
            <div className="qr-fields">{FIELDS[type].map(renderField)}</div>
            {type === 'wifi' && <p className="field-hint">{q.content.wifiHint}</p>}
            {type === 'location' && <p className="field-hint">{q.content.locationHint}</p>}
            {tooLong && (
              <p className="form-status form-status--error" role="alert">
                {q.content.tooLong}
              </p>
            )}
          </fieldset>

          <fieldset className="panel-group">
            <legend>{q.style.heading}</legend>
            <div className="field">
              <span className="field-label">{q.style.presets}</span>
              <div className="qr-presets">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="qr-preset"
                    title={preset.id}
                    aria-label={preset.id}
                    style={{
                      '--swatch-bg': preset.background,
                      '--swatch-fg':
                        preset.colors.type === 'solid'
                          ? preset.colors.color1
                          : `linear-gradient(135deg, ${preset.colors.color1}, ${preset.colors.color2})`,
                    }}
                    onClick={() =>
                      setDesign((current) => ({
                        ...current,
                        colors: { ...current.colors, ...preset.colors },
                        background: preset.background,
                        transparent: false,
                        eyeColorOn: false,
                      }))
                    }
                  />
                ))}
              </div>
            </div>
            <Segmented
              name="qr-dots"
              label={q.style.dots}
              value={design.dotStyle}
              options={DOT_STYLES.map((s) => [s, q.style.dotStyles[s]])}
              onChange={setDesignKey('dotStyle')}
            />
            <Segmented
              name="qr-eye-frame"
              label={q.style.eyeFrame}
              value={design.eyeFrameStyle}
              options={EYE_FRAME_STYLES.map((s) => [s, q.style.eyeStyles[s]])}
              onChange={setDesignKey('eyeFrameStyle')}
            />
            <Segmented
              name="qr-eye-dot"
              label={q.style.eyeDot}
              value={design.eyeDotStyle}
              options={EYE_DOT_STYLES.map((s) => [s, q.style.eyeStyles[s]])}
              onChange={setDesignKey('eyeDotStyle')}
            />
          </fieldset>

          <fieldset className="panel-group">
            <legend>{q.colors.heading}</legend>
            <Segmented
              name="qr-fill"
              label={q.colors.mode}
              value={design.colors.type}
              options={['solid', 'linear', 'radial'].map((s) => [s, q.colors[s]])}
              onChange={setColor('type')}
            />
            <div className="qr-color-row">
              <div className="field field--inline">
                <label htmlFor="qr-c1">{q.colors.color1}</label>
                <input id="qr-c1" type="color" value={design.colors.color1} onChange={(e) => setColor('color1')(e.target.value)} />
              </div>
              {design.colors.type !== 'solid' && (
                <div className="field field--inline">
                  <label htmlFor="qr-c2">{q.colors.color2}</label>
                  <input id="qr-c2" type="color" value={design.colors.color2} onChange={(e) => setColor('color2')(e.target.value)} />
                </div>
              )}
              <div className="field field--inline">
                <label htmlFor="qr-bg">{q.colors.background}</label>
                <input
                  id="qr-bg"
                  type="color"
                  value={design.background}
                  disabled={design.transparent}
                  onChange={(e) => setDesignKey('background')(e.target.value)}
                />
              </div>
            </div>
            {design.colors.type === 'linear' && (
              <RangeField
                label={q.colors.angle}
                value={design.colors.rotation}
                min={0}
                max={360}
                step={5}
                unit="°"
                onChange={setColor('rotation')}
              />
            )}
            <label className="check-field">
              <input
                type="checkbox"
                checked={design.transparent}
                onChange={(e) => setDesignKey('transparent')(e.target.checked)}
              />
              {q.colors.transparent}
            </label>
            <label className="check-field">
              <input
                type="checkbox"
                checked={design.eyeColorOn}
                onChange={(e) => setDesignKey('eyeColorOn')(e.target.checked)}
              />
              {q.colors.eyeColor}
            </label>
            {design.eyeColorOn && (
              <div className="field field--inline">
                <label htmlFor="qr-eye">{q.colors.eyeColorLabel}</label>
                <input id="qr-eye" type="color" value={design.eyeColor} onChange={(e) => setDesignKey('eyeColor')(e.target.value)} />
              </div>
            )}
          </fieldset>

          <fieldset className="panel-group">
            <legend>{q.logo.heading}</legend>
            <div className="tool-actions">
              <label className="social-btn qr-logo-btn">
                <TbPhotoPlus aria-hidden="true" /> {logo ? q.logo.replace : q.logo.add}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="visually-hidden"
                  onChange={(event) => {
                    imageFiles.accept(event.target.files);
                    event.target.value = '';
                  }}
                />
              </label>
              {logo && (
                <button type="button" className="social-btn" onClick={() => setLogo(null)}>
                  <TbTrash aria-hidden="true" /> {q.logo.remove}
                </button>
              )}
            </div>
            {imageFiles.error && <p className="form-status form-status--error">{imageFiles.error}</p>}
            {logo && (
              <>
                <RangeField
                  label={q.logo.size}
                  value={Math.round(logo.size * 100)}
                  min={10}
                  max={35}
                  unit="%"
                  onChange={(value) => setLogo((current) => ({ ...current, size: value / 100 }))}
                />
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={logo.clear}
                    onChange={(e) => setLogo((current) => ({ ...current, clear: e.target.checked }))}
                  />
                  {q.logo.clear}
                </label>
                {levelRaised && <p className="field-hint">{q.logo.levelRaised}</p>}
              </>
            )}
          </fieldset>

          <fieldset className="panel-group">
            <legend>{q.frame.heading}</legend>
            <label className="check-field">
              <input
                type="checkbox"
                checked={frame.enabled}
                onChange={(e) => setFrame((current) => ({ ...current, enabled: e.target.checked }))}
              />
              {q.frame.enable}
            </label>
            {frame.enabled && (
              <>
                <div className="field">
                  <label htmlFor="qr-frame-text">{q.frame.text}</label>
                  <input
                    id="qr-frame-text"
                    maxLength={28}
                    value={frame.text}
                    onChange={(e) => setFrame((current) => ({ ...current, text: e.target.value }))}
                  />
                </div>
                <div className="qr-color-row">
                  <div className="field field--inline">
                    <label htmlFor="qr-frame-color">{q.frame.color}</label>
                    <input
                      id="qr-frame-color"
                      type="color"
                      value={frame.color}
                      onChange={(e) => setFrame((current) => ({ ...current, color: e.target.value }))}
                    />
                  </div>
                  <div className="field field--inline">
                    <label htmlFor="qr-frame-text-color">{q.frame.textColor}</label>
                    <input
                      id="qr-frame-text-color"
                      type="color"
                      value={frame.textColor}
                      onChange={(e) => setFrame((current) => ({ ...current, textColor: e.target.value }))}
                    />
                  </div>
                </div>
              </>
            )}
          </fieldset>

          <fieldset className="panel-group">
            <legend>{q.advanced.heading}</legend>
            <div className="field">
              <label htmlFor="qr-level">{q.advanced.level}</label>
              <select
                id="qr-level"
                value={design.level}
                onChange={(e) => {
                  setLevelRaised(false);
                  setDesignKey('level')(e.target.value);
                }}
              >
                {Object.entries(q.advanced.levels).map(([level, label]) => (
                  <option key={level} value={level}>
                    {label}
                  </option>
                ))}
              </select>
              <small className="field-hint">{q.advanced.levelHint}</small>
            </div>
            <RangeField
              label={q.advanced.margin}
              hint={q.advanced.marginHint}
              value={design.margin}
              min={0}
              max={10}
              onChange={setDesignKey('margin')}
            />
          </fieldset>
        </div>

        <aside className="qr-side" aria-label={q.preview.heading}>
          <div className="panel-group qr-preview-card">
            <div className={`qr-preview${design.transparent ? ' qr-preview--checker' : ''}${empty ? ' qr-preview--sample' : ''}`}>
              {previewSrc && <img src={previewSrc} alt={empty ? '' : payload.slice(0, 120)} />}
            </div>
            {empty ? (
              <p className="field-hint">{q.preview.placeholder}</p>
            ) : (
              <p
                className={`qr-scan qr-scan--${scan ?? 'checking'}`}
                role="status"
                aria-live="polite"
              >
                {scan === 'ok' ? (
                  <TbCircleCheck aria-hidden="true" />
                ) : scan === 'fail' ? (
                  <TbAlertTriangle aria-hidden="true" />
                ) : null}
                {scan === 'ok' ? q.preview.ok : scan === 'fail' ? q.preview.fail : q.preview.checking}
              </p>
            )}
            {matrix && <p className="field-hint">{q.preview.modules.replaceAll('{n}', matrix.count)}</p>}
            {warnings.length > 0 && (
              <ul className="qr-warnings">
                {warnings.map((warning) => (
                  <li key={warning}>
                    <TbAlertTriangle aria-hidden="true" /> {warning}
                  </li>
                ))}
              </ul>
            )}

            <div className="field-row">
              <div className="field">
                <label htmlFor="qr-format">{q.export.format}</label>
                <select
                  id="qr-format"
                  value={output.format}
                  onChange={(e) => setOutput((current) => ({ ...current, format: e.target.value }))}
                >
                  {Object.entries(FORMATS).map(([key, { ext }]) => (
                    <option key={key} value={key}>
                      {ext.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              {output.format !== 'svg' && (
                <div className="field">
                  <label htmlFor="qr-size">{q.export.size}</label>
                  <select
                    id="qr-size"
                    value={output.size}
                    onChange={(e) => setOutput((current) => ({ ...current, size: Number(e.target.value) }))}
                  >
                    {SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size} px
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {output.format === 'svg' && <p className="field-hint">{q.export.svgHint}</p>}
            <div className="tool-actions">
              <button type="button" className="contact-btn" onClick={download} disabled={empty || !svg}>
                <TbDownload aria-hidden="true" /> {q.export.download} {FORMATS[output.format].ext.toUpperCase()}
              </button>
              <button type="button" className="social-btn" onClick={copy} disabled={empty || !svg}>
                <TbClipboardCopy aria-hidden="true" /> {q.export.copy}
              </button>
            </div>
            {notice && (
              <p className="field-hint" role="status">
                {notice}
              </p>
            )}
          </div>
        </aside>
      </div>

      <p className="tool-feedback">
        <Link to={`${to('/feedback')}?tool=${TOOL.id}`} className="link-normal">
          {t.tool.feedbackLink}
        </Link>
      </p>
      <p className="tool-credits">
        {t.tool.credits}{' '}
        <a href="https://github.com/kazuhikoarase/qrcode-generator" target="_blank" rel="noreferrer">
          qrcode-generator
        </a>{' '}
        (MIT) ·{' '}
        <a href="https://github.com/cozmo/jsQR" target="_blank" rel="noreferrer">
          jsQR
        </a>{' '}
        (Apache-2.0) ·{' '}
        <a href="https://github.com/strukturag/libheif" target="_blank" rel="noreferrer">
          libheif
        </a>{' '}
        via{' '}
        <a href="https://github.com/hoppergee/heic-to" target="_blank" rel="noreferrer">
          heic-to
        </a>{' '}
        (LGPL-3.0)
      </p>

      <section className="tool-info" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-heading">
          {t.tool.howHeading}
        </h2>
        <ol className="how-steps">
          {q.how.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <RelatedTools id={TOOL.id} placement="inline" />

      <section className="tool-info" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="section-heading">
          {t.tool.faqHeading}
        </h2>
        <div className="faq">
          {q.faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </section>
  );
}
