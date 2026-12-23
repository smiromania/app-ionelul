import { useState } from 'react';
import { TbDownload, TbPresentation, TbRefresh } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import { formatBytes } from '../../tools/image/codecs';

const TOOL = tools.find((tool) => tool.id === 'pptx-to-pdf');
const ACCEPT = '.pptx,.pptm,.ppsx,.odp,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation';
const MAX_MB = 150;
const PREVIEWS = 6;

export default function PptxToPdf() {
  const { locale, t } = useI18n();
  const s = t.pptxToPdf;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [file, setFile] = useState(null);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total } or { reading: true }
  useJobActivity(progress !== null);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { blob, name, pages, warnings, previews: dataUrl[] }

  async function convert(source, hidden) {
    setError(null);
    setResult(null);
    setProgress({ reading: true });
    try {
      const bytes_ = new Uint8Array(await source.arrayBuffer());
      const deck = /\.odp$/i.test(source.name) ? (await import('../../tools/pptx/odp')).parseOdp(bytes_) : (await import('../../tools/pptx/parse')).parsePptx(bytes_);
      const { deckToPdf } = await import('../../tools/pptx/pdf');
      const bytes = await deckToPdf(deck, { includeHidden: hidden, onProgress: (done, total) => setProgress({ done, total }) });

      // A few thumbnails, drawn from the PDF itself, show what the conversion looks like. They are a bonus: the PDF is fine without them.
      let previews = [];
      let pages = deck.slides.filter((slide) => hidden || !slide.hidden).length;
      try {
        const { openPdf, closePdf, renderPage } = await import('../../tools/pdf/render');
        const pdf = await openPdf(bytes);
        for (let i = 0; i < Math.min(PREVIEWS, pdf.numPages); i++) previews.push((await renderPage(pdf, i, { maxSize: 480 })).toDataURL('image/jpeg', 0.8));
        pages = pdf.numPages;
        closePdf(pdf);
      } catch (previewError) {
        console.error(previewError);
        previews = [];
      }

      setResult({ blob: new Blob([bytes], { type: 'application/pdf' }), name: `${source.name.replace(/\.[^.]+$/, '')}.pdf`, pages, warnings: deck.warnings, previews });
    } catch (convertError) {
      console.error(convertError);
      setError(s.error);
    } finally {
      setProgress(null);
    }
  }

  function load([picked]) {
    if (!picked) return;
    if (picked.size > MAX_MB * 1024 * 1024) {
      setError(s.tooLarge.replace('{max}', MAX_MB));
      return;
    }
    if (/\.ppt$/i.test(picked.name)) {
      setError(s.oldFormat);
      return;
    }
    if (/\.(odt|ods|doc|docx|xls|xlsx)$/i.test(picked.name)) {
      setError(s.notPresentation);
      return;
    }
    setFile(picked);
    convert(picked, includeHidden);
  }

  const busy = progress !== null;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!file ? (
        <FileDrop
          onFiles={load}
          accept={ACCEPT}
          title={s.drop}
          hint={t.tool.drop.hint}
          formats={s.formats}
          icon={TbPresentation}
          error={error ?? undefined}
        />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {busy && (
              <p className="field-hint" role="status">
                {progress.reading ? s.reading : s.converting.replace('{done}', progress.done).replace('{total}', progress.total)}
              </p>
            )}
            {error && (
              <p className="form-status form-status--error" role="alert">
                {error}
              </p>
            )}
            {result && (
              <>
                <ul className="pptx-previews">
                  {result.previews.map((src, i) => (
                    <li key={i}>
                      <img src={src} alt={s.slideAlt.replace('{n}', i + 1)} />
                    </li>
                  ))}
                </ul>
                {result.pages > PREVIEWS && <p className="field-hint">{s.morePages.replace('{n}', result.pages - PREVIEWS)}</p>}
              </>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.result}</legend>
              <p className="field-hint">{file.name}</p>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  disabled={busy}
                  onChange={(e) => {
                    setIncludeHidden(e.target.checked);
                    convert(file, e.target.checked);
                  }}
                />
                {s.hidden}
              </label>
              {result && (
                <>
                  <p className="field-hint">{s.summary.replace('{pages}', result.pages).replace('{size}', formatBytes(result.blob.size))}</p>
                  <div className="tool-actions">
                    <button type="button" className="contact-btn" onClick={() => saveBlob(result.blob, result.name)}>
                      <TbDownload aria-hidden="true" /> {s.download}
                    </button>
                  </div>
                  {result.warnings.length > 0 && (
                    <div className="callout-note">
                      <strong>{s.warningsTitle}</strong>
                      <ul>
                        {result.warnings.map((code) => (
                          <li key={code}>{s.warnings[code] ?? code}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setFile(null);
                  setResult(null);
                  setError(null);
                }}
                disabled={busy}
              >
                <TbRefresh aria-hidden="true" /> {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="pptx" how={s.how} faq={s.faq} />
    </section>
  );
}
