import { useEffect, useMemo, useState } from 'react';
import { TbAlertTriangle, TbCircleCheck, TbClipboardCopy, TbDownload, TbFileTypePdf, TbFileZip } from 'react-icons/tb';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { TYPES, errorKey, errorText, firstColumn, hasGuards, hasText, loadBwip, renderCanvas, renderSvg, withDpi } from '../../tools/barcode';
import { readTextFile } from '../../tools/files';
import { contrastRatio, luminance } from '../../tools/qr/render';

const TOOL = tools.find((tool) => tool.id === 'barcode-generator');
const GROUPS = ['retail', 'general', 'logistics', 'matrix'];
const FORMATS = {
  svg: { mime: 'image/svg+xml', ext: 'svg' },
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
};
const DPIS = [300, 600, 1200];
const ROTATIONS = ['N', 'R', 'I', 'L'];
/** Minimum module width for retail codes: 80% of the nominal 0.33 mm. */
const RETAIL_MIN_MM = 0.264;
const MAX_BATCH = 500;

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

const fileSafe = (text) => text.trim().replace(/[^\p{L}\d.-]+/gu, '_').slice(0, 60) || 'barcode';
const normalize = (text) => text.replace(/[^\p{L}\d]/gu, '').toUpperCase();

/** Segmented control, the same as the QR generator's. */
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

export default function BarcodeGenerator() {
  const { locale, t } = useI18n();
  const s = t.barcode;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [type, setType] = useState('ean13');
  const [value, setValue] = useState(TYPES.ean13.sample);
  const [batch, setBatch] = useState(false);
  const [design, setDesign] = useState({
    moduleMM: TYPES.ean13.moduleMM,
    heightMM: TYPES.ean13.heightMM,
    quietZone: 10,
    showText: true,
    guards: false,
    bearer: true,
    barColor: '#000000',
    background: '#ffffff',
    transparent: false,
    rotate: 'N',
  });
  const [output, setOutput] = useState({ format: 'svg', dpi: 600 });
  const [scanResult, setScanResult] = useState({ key: null, status: null });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [ready, setReady] = useState(false);
  const [skipHeader, setSkipHeader] = useState(false);

  useEffect(() => {
    loadBwip().then(() => setReady(true));
  }, []);

  const spec = TYPES[type];
  const setDesignKey = (key) => (v) => setDesign((current) => ({ ...current, [key]: v }));

  function changeType(next) {
    const wasSample = !value.trim() || value === spec.sample;
    setType(next);
    if (wasSample) setValue(TYPES[next].sample);
    setDesign((current) => ({
      ...current,
      moduleMM: TYPES[next].moduleMM,
      heightMM: TYPES[next].heightMM ?? current.heightMM,
      quietZone: TYPES[next].matrix ? 2 : 10,
    }));
  }

  const lines = useMemo(
    () => (batch ? value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, MAX_BATCH) : [value.trim()].filter(Boolean)),
    [batch, value],
  );
  const first = lines[0] ?? '';

  const rendered = useMemo(() => {
    if (!first || !ready) return null;
    try {
      return renderSvg(type, first, design);
    } catch (error) {
      return { error };
    }
  }, [type, first, design, ready]);

  const batchErrors = useMemo(() => {
    if (!batch || !ready) return [];
    const errors = [];
    for (const [i, line] of lines.entries()) {
      try {
        renderSvg(type, line, design);
      } catch (error) {
        errors.push({ line: i + 1, text: line, error });
      }
    }
    return errors;
  }, [batch, lines, type, design, ready]);

  const svg = rendered?.svg ?? null;
  const previewSrc = svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
  const scanKey = svg ? `${type}\u0000${first}\u0000${svg.length}\u0000${design.moduleMM}` : null;

  // Decode the rendered code, so options that break scanning show up before printing.
  useEffect(() => {
    if (!svg) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      let status = 'fail';
      try {
        const { readImage } = await import('../../tools/scan/read');
        // Three pixels per module, on white, like a decent scanner sees it.
        const { canvas } = renderCanvas(type, first, { ...design, transparent: false, background: design.transparent ? '#ffffff' : design.background }, (25.4 * 3) / design.moduleMM);
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        const codes = await readImage(data);
        // Check digits get appended and Codabar start/stop letters dropped, so compare loosely.
        const strip = (text) => (type === 'codabar' ? normalize(text).replace(/^[A-D]|[A-D]$/g, '') : normalize(text));
        const wanted = strip(first);
        // UPC-E reads back expanded to its UPC-A form, so only the format can be compared.
        status = codes.some((code) => (type === 'upce' ? code.format === 'UPCE' : strip(code.text).includes(wanted)))
          ? 'ok'
          : 'fail';
      } catch (error) {
        console.error(error);
      }
      if (!cancelled) setScanResult({ key: scanKey, status });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [svg, scanKey, type, first, design]);

  const scan = scanResult.key === scanKey ? scanResult.status : 'checking';

  const warnings = [];
  const bg = design.transparent ? '#ffffff' : design.background;
  if (contrastRatio(design.barColor, bg) < 4) warnings.push(s.warnings.contrast);
  if (luminance(design.barColor) > luminance(bg)) warnings.push(s.warnings.inverted);
  if (spec.group === 'retail' && design.moduleMM < RETAIL_MIN_MM) warnings.push(s.warnings.small);
  if (!spec.matrix && design.quietZone < 10) warnings.push(s.warnings.quietZone);

  const errorMessage = rendered?.error
    ? `${s.errors[errorKey(rendered.error)] ?? s.errors.generic} ${errorText(rendered.error)}`.trim()
    : null;

  async function blobFor(text) {
    const format = FORMATS[output.format];
    if (output.format === 'svg') return new Blob([renderSvg(type, text, design).svg], { type: format.mime });
    const opts = output.format === 'jpeg' && design.transparent ? { ...design, transparent: false, background: '#ffffff' } : design;
    const { canvas } = renderCanvas(type, text, opts, output.dpi);
    return withDpi(await canvasToBlob(canvas, format.mime, 0.95), output.dpi);
  }

  async function download() {
    saveBlob(await blobFor(first), `${type}-${fileSafe(first)}.${FORMATS[output.format].ext}`);
  }

  async function copy() {
    try {
      const { canvas } = renderCanvas(type, first, design, 300);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasToBlob(canvas, 'image/png') })]);
      setNotice(s.export.copied);
    } catch {
      setNotice(s.export.copyFailed);
    }
    setTimeout(() => setNotice(null), 3000);
  }

  async function loadList(file) {
    if (!file) return;
    const values = firstColumn(await readTextFile(file), skipHeader);
    setValue(values.join('\n'));
  }

  const good = lines.filter((_, i) => !batchErrors.some((e) => e.line === i + 1));

  async function downloadZip() {
    setBusy(true);
    try {
      const { zipSync } = await import('fflate');
      const files = {};
      const used = new Set();
      for (const line of good) {
        let name = `${type}-${fileSafe(line)}`;
        for (let n = 2; used.has(name); n++) name = `${type}-${fileSafe(line)}-${n}`;
        used.add(name);
        files[`${name}.${FORMATS[output.format].ext}`] = new Uint8Array(await (await blobFor(line)).arrayBuffer());
      }
      saveBlob(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), `barcodes-${type}.zip`);
    } finally {
      setBusy(false);
    }
  }

  /** A4 sheet, codes at their true size in a grid, ready to print on labels or paper. */
  async function downloadSheet() {
    setBusy(true);
    try {
      const { PDFDocument } = await import('@cantoo/pdf-lib');
      const pdf = await PDFDocument.create();
      const pt = 72 / 25.4;
      const page = { w: 210, h: 297, margin: 10, gap: 6 };
      let doc = null;
      let x = page.margin;
      let y = page.margin;
      let rowH = 0;
      for (const line of good) {
        const { canvas } = renderCanvas(type, line, { ...design, transparent: false, background: design.transparent ? '#ffffff' : design.background }, 600);
        const w = canvas.width / (600 / 25.4);
        const h = canvas.height / (600 / 25.4);
        if (x + w > page.w - page.margin && x > page.margin) {
          x = page.margin;
          y += rowH + page.gap;
          rowH = 0;
        }
        if (!doc || y + h > page.h - page.margin) {
          doc = pdf.addPage([page.w * pt, page.h * pt]);
          x = page.margin;
          y = page.margin;
          rowH = 0;
        }
        const png = await pdf.embedPng(new Uint8Array(await (await canvasToBlob(canvas, 'image/png')).arrayBuffer()));
        doc.drawImage(png, { x: x * pt, y: (page.h - y - h) * pt, width: w * pt, height: h * pt });
        x += w + page.gap;
        rowH = Math.max(rowH, h);
      }
      pdf.setTitle(s.sheetTitle);
      pdf.setProducer('app.ionelul.com');
      saveBlob(new Blob([await pdf.save()], { type: 'application/pdf' }), `barcodes-${type}.pdf`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="qr-workspace">
        <div className="qr-options">
          <fieldset className="panel-group">
            <legend>{s.content.heading}</legend>
            <div className="field">
              <label htmlFor="bc-type">{s.content.type}</label>
              <select id="bc-type" value={type} onChange={(e) => changeType(e.target.value)}>
                {GROUPS.map((group) => (
                  <optgroup key={group} label={s.groups[group]}>
                    {Object.entries(TYPES)
                      .filter(([, item]) => item.group === group)
                      .map(([id]) => (
                        <option key={id} value={id}>
                          {s.types[id].name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <small className="field-hint">{s.types[type].use}</small>
            </div>
            <div className="field">
              <label htmlFor="bc-value">{batch ? s.content.values : s.content.value}</label>
              {batch ? (
                <textarea id="bc-value" rows={8} value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} />
              ) : (
                <input id="bc-value" value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} autoComplete="off" />
              )}
              <small className="field-hint">{s.types[type].hint}</small>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={batch} onChange={(e) => setBatch(e.target.checked)} />
              {s.content.batch}
            </label>
            {batch && (
              <div className="field">
                <label htmlFor="bc-file">{s.content.file}</label>
                <input
                  id="bc-file"
                  type="file"
                  accept=".csv,.tsv,.txt,text/*"
                  onChange={(event) => {
                    loadList(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                <label className="check-field">
                  <input type="checkbox" checked={skipHeader} onChange={(e) => setSkipHeader(e.target.checked)} />
                  {s.content.skipHeader}
                </label>
                <small className="field-hint">{s.content.fileHint}</small>
              </div>
            )}
            {batch && (
              <p className="field-hint">
                {s.content.batchCount.replace('{n}', lines.length).replace('{max}', MAX_BATCH)}
              </p>
            )}
            {errorMessage && (
              <p className="form-status form-status--error" role="alert">
                {errorMessage}
              </p>
            )}
            {batch && batchErrors.length > 0 && (
              <ul className="qr-warnings">
                {batchErrors.slice(0, 8).map((item) => (
                  <li key={item.line}>
                    <TbAlertTriangle aria-hidden="true" />
                    {s.content.lineError.replace('{n}', item.line).replace('{text}', item.text)}{' '}
                    {s.errors[errorKey(item.error)] ?? errorText(item.error)}
                  </li>
                ))}
                {batchErrors.length > 8 && <li>{s.content.moreErrors.replace('{n}', batchErrors.length - 8)}</li>}
              </ul>
            )}
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.size.heading}</legend>
            <RangeField
              label={spec.matrix ? s.size.cell : s.size.module}
              hint={spec.matrix ? undefined : s.size.moduleHint}
              value={design.moduleMM}
              min={spec.matrix ? 0.2 : 0.15}
              max={spec.matrix ? 2 : 1}
              step={0.01}
              unit=" mm"
              onChange={setDesignKey('moduleMM')}
            />
            {!spec.matrix && (
              <RangeField
                label={s.size.height}
                value={design.heightMM}
                min={4}
                max={60}
                step={0.5}
                unit=" mm"
                onChange={setDesignKey('heightMM')}
              />
            )}
            <RangeField
              label={s.size.quietZone}
              hint={s.size.quietZoneHint}
              value={design.quietZone}
              min={0}
              max={20}
              onChange={setDesignKey('quietZone')}
            />
            <Segmented
              name="bc-rotate"
              label={s.size.rotate}
              value={design.rotate}
              options={ROTATIONS.map((r, i) => [r, `${i * 90}°`])}
              onChange={setDesignKey('rotate')}
            />
          </fieldset>

          <fieldset className="panel-group">
            <legend>{s.style.heading}</legend>
            {hasText(type) && (
              <label className="check-field">
                <input type="checkbox" checked={design.showText} onChange={(e) => setDesignKey('showText')(e.target.checked)} />
                {s.style.showText}
              </label>
            )}
            {hasGuards(type) && (
              <label className="check-field">
                <input type="checkbox" checked={design.guards} onChange={(e) => setDesignKey('guards')(e.target.checked)} />
                {s.style.guards}
              </label>
            )}
            {type === 'itf14' && (
              <label className="check-field">
                <input type="checkbox" checked={design.bearer} onChange={(e) => setDesignKey('bearer')(e.target.checked)} />
                {s.style.bearer}
              </label>
            )}
            <div className="qr-color-row">
              <div className="field field--inline">
                <label htmlFor="bc-bars">{s.style.bars}</label>
                <input id="bc-bars" type="color" value={design.barColor} onChange={(e) => setDesignKey('barColor')(e.target.value)} />
              </div>
              <div className="field field--inline">
                <label htmlFor="bc-bg">{s.style.background}</label>
                <input
                  id="bc-bg"
                  type="color"
                  value={design.background}
                  disabled={design.transparent}
                  onChange={(e) => setDesignKey('background')(e.target.value)}
                />
              </div>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={design.transparent} onChange={(e) => setDesignKey('transparent')(e.target.checked)} />
              {s.style.transparent}
            </label>
          </fieldset>
        </div>

        <aside className="qr-side" aria-label={s.preview.heading}>
          <div className="panel-group qr-preview-card">
            <PreviewDock className={`qr-preview bc-preview${design.transparent ? ' qr-preview--checker' : ''}`}>
              {previewSrc && <img src={previewSrc} alt={first.slice(0, 120)} />}
            </PreviewDock>
            {rendered?.svg && (
              <>
                <p className={`qr-scan qr-scan--${scan}`} role="status" aria-live="polite">
                  {scan === 'ok' ? <TbCircleCheck aria-hidden="true" /> : scan === 'fail' ? <TbAlertTriangle aria-hidden="true" /> : null}
                  {s.preview[scan]}
                </p>
                <p className="field-hint">
                  {s.preview.size
                    .replace('{w}', rendered.widthMM.toFixed(1))
                    .replace('{h}', rendered.heightMM.toFixed(1))}
                </p>
              </>
            )}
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
                <label htmlFor="bc-format">{s.export.format}</label>
                <select id="bc-format" value={output.format} onChange={(e) => setOutput((c) => ({ ...c, format: e.target.value }))}>
                  {Object.entries(FORMATS).map(([key, { ext }]) => (
                    <option key={key} value={key}>
                      {ext.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              {output.format !== 'svg' && (
                <div className="field">
                  <label htmlFor="bc-dpi">{s.export.dpi}</label>
                  <select id="bc-dpi" value={output.dpi} onChange={(e) => setOutput((c) => ({ ...c, dpi: Number(e.target.value) }))}>
                    {DPIS.map((dpi) => (
                      <option key={dpi} value={dpi}>
                        {dpi} DPI
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <p className="field-hint">{output.format === 'svg' ? s.export.svgHint : s.export.dpiHint}</p>
            <div className="tool-actions">
              <button type="button" className="contact-btn" onClick={download} disabled={!svg || busy}>
                <TbDownload aria-hidden="true" /> {s.export.download} {FORMATS[output.format].ext.toUpperCase()}
              </button>
              <button type="button" className="social-btn" onClick={copy} disabled={!svg || busy}>
                <TbClipboardCopy aria-hidden="true" /> {s.export.copy}
              </button>
            </div>
            {batch && good.length > 0 && (
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={downloadZip} disabled={busy}>
                  <TbFileZip aria-hidden="true" /> {s.export.zip.replace('{n}', good.length)}
                </button>
                <button type="button" className="social-btn" onClick={downloadSheet} disabled={busy}>
                  <TbFileTypePdf aria-hidden="true" /> {s.export.sheet}
                </button>
              </div>
            )}
            {notice && (
              <p className="field-hint" role="status">
                {notice}
              </p>
            )}
          </div>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="bwip" how={s.how} faq={s.faq} />
    </section>
  );
}
