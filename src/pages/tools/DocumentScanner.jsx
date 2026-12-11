import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TbArrowBackUp,
  TbArrowLeft,
  TbArrowRight,
  TbCheck,
  TbCrop,
  TbDownload,
  TbPlus,
  TbResize,
  TbRotate2,
  TbRotateClockwise2,
  TbScan,
  TbTrash,
} from 'react-icons/tb';
import Dropzone from '../../components/tool/Dropzone';
import PreviewDock from '../../components/tool/PreviewDock';
import RangeField from '../../components/tool/RangeField';
import ToolHeader from '../../components/tool/ToolHeader';
import RelatedTools from '../../components/RelatedTools';
import useImageFiles, { IMAGE_ACCEPT } from '../../components/tool/useImageFiles';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import CornerEditor from '../../tools/document-scanner/CornerEditor';
import { PRESETS, renderScan } from '../../tools/document-scanner/filters';
import { DEFAULT_QUAD, FULL_QUAD, detectDocument, measureQuad, warpQuad } from '../../tools/document-scanner/geometry';
import { PAGE_SIZES, buildPdf } from '../../tools/document-scanner/pdf';
import { canvasToBlob } from '../../tools/image/codecs';
import { yieldToMain } from '../../tools/yieldToMain';

const TOOL = tools.find((tool) => tool.id === 'document-scanner');

const MAX_MEGAPIXELS = 50;
/** Kept per page: plenty for 300 DPI A4 (3508 px) without hoarding memory. */
const FULL_MAX = 4000;
/** Corner editor and preview source. */
const PREVIEW_MAX = 1400;
/** Longest side of the on-screen result. */
const RESULT_MAX = 1100;
const THUMB_MAX = 220;
/** Inches, portrait. */
const PAPER_INCHES = { a4: [8.27, 11.69], letter: [8.5, 11] };

const IMAGE_FORMATS = {
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  png: { mime: 'image/png', ext: 'png' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

const DEFAULT_OUTPUT = { format: 'pdf', pageSize: 'auto', fit: false, dpi: 200, quality: 85, layout: 'single' };
/** ID-1 card (ISO 7810), the size of an ID card or driving licence, in mm. */
const CARD_MM = { long: 85.6, short: 54 };
const CARD_MARGIN_MM = 20;
const CARD_GAP_MM = 10;
/**
 * Pull each corner this far towards the middle before flattening, so the
 * desk and the paper's own shadow don't show as a dark line along the edges.
 */
const EDGE_TRIM = 0.012;

let nextPageId = 1;

function scaledCanvas(source, max) {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Final page size in pixels (after rotation) and in PDF points. "auto" keeps
 * the page's own proportions, capped at the A4 length for the chosen DPI;
 * A4/Letter stretch the flattened page to that paper, the way scanner apps do.
 * With `fit`, the page keeps its proportions inside the paper instead
 * (`content` is its size) and the rest of the sheet is blank paper.
 */
function pageGeometry(page, output) {
  const measured = measureQuad(page.quad, page.full.width, page.full.height);
  const odd = page.rotation % 2 !== 0;
  let width = odd ? measured.height : measured.width;
  let height = odd ? measured.width : measured.height;

  if (output.pageSize === 'auto') {
    const cap = (PAPER_INCHES.a4[1] * output.dpi) / Math.max(width, height);
    const scale = Math.min(1, cap);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
    return {
      width,
      height,
      pageWidth: (width / output.dpi) * 72,
      pageHeight: (height / output.dpi) * 72,
    };
  }

  const landscape = width > height;
  const [shortIn, longIn] = PAPER_INCHES[output.pageSize];
  const paper = PAGE_SIZES[output.pageSize];
  const sheetW = Math.round((landscape ? longIn : shortIn) * output.dpi);
  const sheetH = Math.round((landscape ? shortIn : longIn) * output.dpi);
  const k = Math.min(sheetW / width, sheetH / height);
  return {
    width: sheetW,
    height: sheetH,
    pageWidth: landscape ? paper.height : paper.width,
    pageHeight: landscape ? paper.width : paper.height,
    content: output.fit ? { width: width * k, height: height * k } : null,
  };
}

/** Flattens a page from `source` so the final (rotated) size fits `max`. */
function flatten(page, source, output, max = Infinity) {
  const { width, height, content } = pageGeometry(page, output);
  const scale = Math.min(1, max / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (!content) return flattenTo(page, source, w, h);
  // Padded before the filters, so tint and scanner effects cover the whole sheet.
  const cw = Math.max(1, Math.min(w, Math.round(content.width * scale)));
  const ch = Math.max(1, Math.min(h, Math.round(content.height * scale)));
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(flattenTo(page, source, cw, ch), Math.round((w - cw) / 2), Math.round((h - ch) / 2));
  return sheet;
}

/** Flattens a page to exactly w x h pixels (after rotation). */
function flattenTo(page, source, w, h) {
  const odd = page.rotation % 2 !== 0;
  const cx = page.quad.reduce((sum, p) => sum + p.x, 0) / 4;
  const cy = page.quad.reduce((sum, p) => sum + p.y, 0) / 4;
  const trimmed = page.quad.map((p) => ({ x: p.x + (cx - p.x) * EDGE_TRIM, y: p.y + (cy - p.y) * EDGE_TRIM }));
  return warpQuad(source, trimmed, odd ? h : w, odd ? w : h, page.rotation);
}

/** Pixel size of a page at real ID-card size, keeping its proportions. */
function cardPixels(page, dpi) {
  const measured = measureQuad(page.quad, page.full.width, page.full.height);
  const odd = page.rotation % 2 !== 0;
  const width = odd ? measured.height : measured.width;
  const height = odd ? measured.width : measured.height;
  const landscape = width >= height;
  const boxW = ((landscape ? CARD_MM.long : CARD_MM.short) / 25.4) * dpi;
  const boxH = ((landscape ? CARD_MM.short : CARD_MM.long) / 25.4) * dpi;
  const k = Math.min(boxW / width, boxH / height);
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
}

/** Two pages (front and back) at real card size on one sheet, stacked and centred. */
function cardSheet(pair, output, settings) {
  const paper = output.pageSize === 'letter' ? 'letter' : 'a4';
  const [shortIn, longIn] = PAPER_INCHES[paper];
  const sheet = document.createElement('canvas');
  sheet.width = Math.round(shortIn * output.dpi);
  sheet.height = Math.round(longIn * output.dpi);
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  const mm = output.dpi / 25.4;
  let y = CARD_MARGIN_MM * mm;
  for (const page of pair) {
    const { w, h } = cardPixels(page, output.dpi);
    const scan = renderScan(flattenTo(page, page.full, w, h), settings);
    ctx.drawImage(scan, Math.round((sheet.width - w) / 2), Math.round(y), w, h);
    y += h + CARD_GAP_MM * mm;
  }
  return { sheet, paper };
}


function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

export default function DocumentScanner() {
  const { locale, t, to } = useI18n();
  const s = t.scanner;
  useSeo({
    locale,
    ...pageMeta(locale, TOOL.id),
    basePath: TOOL.path,
    jsonLd: pageJsonLd(locale, TOOL.id),
  });

  const [pages, setPages] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState('crop'); // crop | edit
  const [preset, setPreset] = useState('enhanced');
  const [settings, setSettings] = useState(PRESETS.enhanced);
  const [output, setOutput] = useState(DEFAULT_OUTPUT);
  const [thumbs, setThumbs] = useState({});
  const [loadError, setLoadError] = useState(null);
  const [exporting, setExporting] = useState(null); // { done, total }

  const resultRef = useRef(null);

  const selectedIndex = pages.findIndex((page) => page.id === selectedId);
  const selected = pages[selectedIndex];

  async function addPage(file) {
    try {
      const bitmap = await createImageBitmap(file);
      if ((bitmap.width * bitmap.height) / 1e6 > MAX_MEGAPIXELS) {
        bitmap.close();
        setLoadError(t.tool.drop.tooLarge.replace('{max}', MAX_MEGAPIXELS));
        return;
      }
      const full = scaledCanvas(bitmap, FULL_MAX);
      bitmap.close();
      const preview = scaledCanvas(full, PREVIEW_MAX);
      const detected = detectDocument(preview);
      const page = {
        id: nextPageId++,
        name: file.name,
        full,
        preview,
        quad: detected ?? DEFAULT_QUAD,
        detected: Boolean(detected),
        rotation: 0,
      };
      setLoadError(null);
      setPages((current) => [...current, page]);
      setSelectedId(page.id);
      setMode('crop');
    } catch (error) {
      console.error(error);
      setLoadError(t.tool.drop.invalid);
    }
  }

  const adder = useImageFiles(addPage);

  const updatePage = (id, patch) =>
    setPages((current) => current.map((page) => (page.id === id ? { ...page, ...patch } : page)));

  function removePage(id) {
    const index = pages.findIndex((page) => page.id === id);
    const remaining = pages.filter((page) => page.id !== id);
    setPages(remaining);
    setSelectedId(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
    setMode('edit');
  }

  function movePage(id, delta) {
    setPages((current) => {
      const index = current.findIndex((page) => page.id === id);
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function applyPreset(key) {
    setPreset(key);
    setSettings(PRESETS[key]);
  }

  const setSetting = (key) => (value) => {
    setPreset(null);
    setSettings((current) => ({ ...current, [key]: value }));
  };
  const setOut = (key) => (value) => setOutput((current) => ({ ...current, [key]: value }));

  // Result preview for the selected page.
  useEffect(() => {
    if (mode !== 'edit' || !selected) return undefined;
    const frame = requestAnimationFrame(() => {
      // renderScan scales its pixel effects by page width, so this small
      // preview looks like the full-size export.
      const scan = renderScan(flatten(selected, selected.preview, output, RESULT_MAX), settings);
      const target = resultRef.current;
      if (!target) return;
      target.width = scan.width;
      target.height = scan.height;
      target.getContext('2d').drawImage(scan, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [mode, selected, settings, output]);

  // Thumbnails for every page, debounced so slider drags stay smooth.
  useEffect(() => {
    if (pages.length === 0) return undefined;
    let stale = false;
    const timer = setTimeout(async () => {
      const next = {};
      for (const page of pages) {
        await yieldToMain();
        if (stale) return;
        const scan = renderScan(flatten(page, page.preview, output, THUMB_MAX), settings);
        next[page.id] = scan.toDataURL('image/jpeg', 0.7);
      }
      setThumbs(next);
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [pages, settings, output]);

  async function download() {
    const pdf = output.format === 'pdf';
    const cards = pdf && output.layout === 'idcard';
    const targets = cards ? Array.from({ length: Math.ceil(pages.length / 2) }, (_, i) => pages.slice(i * 2, i * 2 + 2)) : pdf ? pages : [selected];
    setExporting({ done: 0, total: targets.length });
    try {
      const rendered = [];
      for (const [i, page] of targets.entries()) {
        setExporting({ done: i, total: targets.length });
        await nextFrame();
        let geometry;
        let scan;
        if (cards) {
          const built = cardSheet(page, output, settings);
          scan = built.sheet;
          const paper = PAGE_SIZES[built.paper];
          geometry = { pageWidth: paper.width, pageHeight: paper.height };
        } else {
          geometry = pageGeometry(page, output);
          scan = renderScan(flatten(page, page.full, output), settings);
        }
        const format = pdf ? IMAGE_FORMATS.jpeg : IMAGE_FORMATS[output.format];
        const lossy = format.mime !== 'image/png';
        const blob = await canvasToBlob(scan, format.mime, lossy ? output.quality / 100 : undefined);
        rendered.push({ blob, geometry, width: scan.width, height: scan.height });
      }

      const stamp = new Date().toISOString().slice(0, 10);
      if (pdf) {
        const pdfPages = await Promise.all(
          rendered.map(async ({ blob, geometry, width, height }) => ({
            jpeg: new Uint8Array(await blob.arrayBuffer()),
            width,
            height,
            pageWidth: geometry.pageWidth,
            pageHeight: geometry.pageHeight,
          })),
        );
        saveBlob(buildPdf(pdfPages, { title: `Scan ${stamp}` }), `scan-${stamp}.pdf`);
      } else {
        saveBlob(rendered[0].blob, `scan-${stamp}-page-${selectedIndex + 1}.${IMAGE_FORMATS[output.format].ext}`);
      }
    } finally {
      setExporting(null);
    }
  }

  function startOver() {
    setPages([]);
    setSelectedId(null);
    setThumbs({});
    setMode('crop');
  }

  const fitA4 = output.pageSize === 'a4' && output.fit;

  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {pages.length === 0 && <Dropzone onFile={addPage} error={loadError} multiple camera />}

      {selected && (
        <div className="bgr-workspace scan-workspace">
          <div className="scan-main">
            <div className="scan-toolbar">
              <span className="scan-toolbar__label">
                {fill(s.pages.page, { n: selectedIndex + 1, total: pages.length })}
              </span>
              <div className="scan-toolbar__actions">
                <button
                  type="button"
                  className="icon-btn"
                  title={s.pages.rotateLeft}
                  onClick={() => updatePage(selected.id, { rotation: (selected.rotation + 3) % 4 })}
                >
                  <TbRotate2 aria-hidden="true" />
                  <span className="visually-hidden">{s.pages.rotateLeft}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={s.pages.rotateRight}
                  onClick={() => updatePage(selected.id, { rotation: (selected.rotation + 1) % 4 })}
                >
                  <TbRotateClockwise2 aria-hidden="true" />
                  <span className="visually-hidden">{s.pages.rotateRight}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={s.pages.moveLeft}
                  disabled={selectedIndex === 0}
                  onClick={() => movePage(selected.id, -1)}
                >
                  <TbArrowLeft aria-hidden="true" />
                  <span className="visually-hidden">{s.pages.moveLeft}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={s.pages.moveRight}
                  disabled={selectedIndex === pages.length - 1}
                  onClick={() => movePage(selected.id, 1)}
                >
                  <TbArrowRight aria-hidden="true" />
                  <span className="visually-hidden">{s.pages.moveRight}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  title={s.pages.remove}
                  onClick={() => removePage(selected.id)}
                >
                  <TbTrash aria-hidden="true" />
                  <span className="visually-hidden">{s.pages.remove}</span>
                </button>
              </div>
            </div>

            {mode === 'crop' ? (
              <div className="scan-crop">
                <p className="field-hint">{selected.detected ? s.crop.hint : s.crop.notFound}</p>
                <CornerEditor
                  key={selected.id}
                  image={selected.preview}
                  quad={selected.quad}
                  labels={s.crop.corners}
                  onChange={(quad) => updatePage(selected.id, { quad })}
                />
                <div className="tool-actions">
                  <button type="button" className="contact-btn" onClick={() => setMode('edit')}>
                    <TbCheck aria-hidden="true" /> {s.crop.apply}
                  </button>
                  <button
                    type="button"
                    className="social-btn"
                    onClick={() => {
                      const quad = detectDocument(selected.preview);
                      updatePage(selected.id, { quad: quad ?? DEFAULT_QUAD, detected: Boolean(quad) });
                    }}
                  >
                    <TbScan aria-hidden="true" /> {s.crop.auto}
                  </button>
                  <button
                    type="button"
                    className="social-btn"
                    onClick={() => updatePage(selected.id, { quad: FULL_QUAD })}
                  >
                    <TbArrowBackUp aria-hidden="true" /> {s.crop.full}
                  </button>
                </div>
              </div>
            ) : (
              <PreviewDock className="scan-result">
                <canvas ref={resultRef} aria-label={fill(s.pages.thumb, { n: selectedIndex + 1 })} />
                <button type="button" className="scan-result__crop" onClick={() => setMode('crop')}>
                  <TbCrop aria-hidden="true" /> {s.pages.crop}
                </button>
              </PreviewDock>
            )}

            <ol className="scan-pages" aria-label={s.pages.heading}>
              {pages.map((page, index) => (
                <li key={page.id}>
                  <button
                    type="button"
                    className={`scan-thumb${page.id === selectedId ? ' scan-thumb--active' : ''}`}
                    aria-current={page.id === selectedId ? 'true' : undefined}
                    onClick={() => {
                      setSelectedId(page.id);
                      setMode('edit');
                    }}
                  >
                    {thumbs[page.id] ? (
                      <img src={thumbs[page.id]} alt="" />
                    ) : (
                      <span className="scan-thumb__placeholder" />
                    )}
                    <span className="scan-thumb__number">{fill(s.pages.thumb, { n: index + 1 })}</span>
                  </button>
                </li>
              ))}
              <li>
                <label className="scan-thumb scan-thumb--add" aria-busy={adder.converting}>
                  <TbPlus aria-hidden="true" />
                  <span>{adder.converting ? s.pages.adding : s.pages.add}</span>
                  <input
                    type="file"
                    accept={IMAGE_ACCEPT}
                    multiple
                    className="visually-hidden"
                    disabled={adder.converting}
                    onChange={(event) => {
                      adder.accept(event.target.files);
                      event.target.value = '';
                    }}
                  />
                </label>
              </li>
            </ol>
            {(adder.error || loadError) && (
              <p className="form-status form-status--error" role="alert">
                {adder.error || loadError}
              </p>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.presets.heading}</legend>
              <div className="preset-grid">
                {Object.keys(PRESETS).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`preset-btn${preset === key ? ' active' : ''}`}
                    aria-pressed={preset === key}
                    onClick={() => applyPreset(key)}
                  >
                    {s.presets[key]}
                  </button>
                ))}
              </div>
              {pages.length > 1 && <p className="field-hint">{s.presets.allPages}</p>}
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.adjust.heading}</legend>
              <div className="segmented" role="radiogroup" aria-label={s.adjust.mode}>
                {['color', 'gray', 'bw'].map((value) => (
                  <label key={value} className={settings.mode === value ? 'active' : ''}>
                    <input
                      type="radio"
                      name="scan-mode"
                      value={value}
                      checked={settings.mode === value}
                      onChange={() => setSetting('mode')(value)}
                      className="visually-hidden"
                    />
                    {s.adjust[value]}
                  </label>
                ))}
              </div>
              <RangeField
                label={s.adjust.whiten}
                hint={s.adjust.whitenHint}
                value={settings.whiten}
                min={0}
                max={100}
                unit="%"
                onChange={setSetting('whiten')}
              />
              {settings.mode === 'bw' && (
                <RangeField
                  label={s.adjust.threshold}
                  hint={s.adjust.thresholdHint}
                  value={settings.threshold}
                  min={5}
                  max={95}
                  unit="%"
                  onChange={setSetting('threshold')}
                />
              )}
              <RangeField
                label={s.adjust.brightness}
                value={settings.brightness}
                min={-50}
                max={50}
                onChange={setSetting('brightness')}
              />
              <RangeField
                label={s.adjust.contrast}
                value={settings.contrast}
                min={-50}
                max={50}
                onChange={setSetting('contrast')}
              />
              <RangeField
                label={s.adjust.sharpen}
                value={settings.sharpen}
                min={0}
                max={100}
                unit="%"
                onChange={setSetting('sharpen')}
              />
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.effects.heading}</legend>
              <p className="field-hint">{s.effects.hint}</p>
              <RangeField
                label={s.effects.grain}
                value={settings.grain}
                min={0}
                max={100}
                unit="%"
                onChange={setSetting('grain')}
              />
              <RangeField
                label={s.effects.tilt}
                hint={s.effects.tiltHint}
                value={settings.tilt}
                min={-3}
                max={3}
                step={0.1}
                unit="°"
                onChange={setSetting('tilt')}
              />
              <RangeField
                label={s.effects.shadow}
                value={settings.shadow}
                min={0}
                max={100}
                unit="%"
                onChange={setSetting('shadow')}
              />
              <RangeField
                label={s.effects.softness}
                value={settings.softness}
                min={0}
                max={100}
                unit="%"
                onChange={setSetting('softness')}
              />
              <div className="segmented" role="radiogroup" aria-label={s.effects.paper}>
                {['white', 'warm', 'gray'].map((value) => (
                  <label key={value} className={settings.paper === value ? 'active' : ''}>
                    <input
                      type="radio"
                      name="scan-paper"
                      value={value}
                      checked={settings.paper === value}
                      onChange={() => setSetting('paper')(value)}
                      className="visually-hidden"
                    />
                    {s.effects[value]}
                  </label>
                ))}
              </div>
              <button type="button" className="text-btn" onClick={() => applyPreset('original')}>
                <TbArrowBackUp aria-hidden="true" /> {s.effects.reset}
              </button>
            </fieldset>

            <fieldset className="panel-group">
              <legend>{s.save.heading}</legend>
              <div className="field-row field-row--tight">
                <div className="field">
                  <label htmlFor="scan-format">{s.save.format}</label>
                  <select id="scan-format" value={output.format} onChange={(e) => setOut('format')(e.target.value)}>
                    <option value="pdf">{fill(s.save.pdf, { n: pages.length })}</option>
                    {Object.entries(IMAGE_FORMATS).map(([key, { ext }]) => (
                      <option key={key} value={key}>
                        {fill(s.save.image, { format: ext.toUpperCase(), n: selectedIndex + 1 })}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="scan-size">{s.save.pageSize}</label>
                  <select
                    id="scan-size"
                    value={output.pageSize}
                    onChange={(e) => setOutput((current) => ({ ...current, pageSize: e.target.value, fit: false }))}
                  >
                    {['auto', 'a4', 'letter'].map((key) => (
                      <option key={key} value={key}>
                        {s.save[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="scan-dpi">{s.save.dpi}</label>
                  <select id="scan-dpi" value={output.dpi} onChange={(e) => setOut('dpi')(Number(e.target.value))}>
                    {[150, 200, 300].map((dpi) => (
                      <option key={dpi} value={dpi}>
                        {dpi} DPI
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {!(output.format === 'pdf' && output.layout === 'idcard') && (
                <button
                  type="button"
                  className={`preset-btn scan-fit${fitA4 ? ' active' : ''}`}
                  aria-pressed={fitA4}
                  onClick={() =>
                    setOutput((current) => (fitA4 ? { ...current, fit: false } : { ...current, pageSize: 'a4', fit: true }))
                  }
                >
                  <TbResize aria-hidden="true" /> {s.save.fitA4}
                </button>
              )}
              {output.format === 'pdf' && (
                <div className="field">
                  <label htmlFor="scan-layout">{s.save.layout}</label>
                  <select id="scan-layout" value={output.layout} onChange={(e) => setOut('layout')(e.target.value)}>
                    {['single', 'idcard'].map((key) => (
                      <option key={key} value={key}>
                        {s.save.layouts[key]}
                      </option>
                    ))}
                  </select>
                  {output.layout === 'idcard' && <small className="field-hint">{s.save.idcardHint}</small>}
                </div>
              )}
              {output.format !== 'png' && (
                <RangeField
                  label={s.save.quality}
                  value={output.quality}
                  min={40}
                  max={100}
                  unit="%"
                  onChange={setOut('quality')}
                />
              )}
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={Boolean(exporting)}>
                  <TbDownload aria-hidden="true" />{' '}
                  {exporting
                    ? fill(s.save.preparing, { n: exporting.done + 1, total: exporting.total })
                    : s.save.download}
                </button>
                <button type="button" className="social-btn" onClick={startOver}>
                  <TbArrowBackUp aria-hidden="true" /> {s.save.startOver}
                </button>
              </div>
            </fieldset>
          </div>
        </div>
      )}

      <p className="tool-feedback">
        <Link to={`${to('/feedback')}?tool=${TOOL.id}`} className="link-normal">
          {t.tool.feedbackLink}
        </Link>
      </p>
      {/* libheif is LGPL-3.0: name it and link its source. */}
      <p className="tool-credits">
        {t.tool.credits}{' '}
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
          {s.how.map((step) => (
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
          {s.faq.map((item) => (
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
