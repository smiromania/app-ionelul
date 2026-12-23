import { useState } from 'react';
import { TbDownload, TbFileTypeDocx, TbRefresh } from 'react-icons/tb';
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

const TOOL = tools.find((tool) => tool.id === 'office-to-pdf');
const ACCEPT = '.docx,.docm,.dotx,.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_MB = 100;
const PREVIEWS = 6;
const kindOf = (name) => (/\.(docx|docm|dotx)$/i.test(name) ? 'word' : /\.(xlsx|xlsm)$/i.test(name) ? 'excel' : null);

export default function OfficeToPdf() {
  const { locale, t } = useI18n();
  const s = t.officeToPdf;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [file, setFile] = useState(null);
  const [options, setOptions] = useState({ pageNumbers: false, gridlines: true });
  const [progress, setProgress] = useState(null); // { reading: true } or { text }
  useJobActivity(progress !== null);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { blob, name, pages, warnings, previews: dataUrl[] }

  async function convert(source, opts) {
    setError(null);
    setResult(null);
    setProgress({ reading: true });
    try {
      const bytes = new Uint8Array(await source.arrayBuffer());
      let pdf;
      let warnings;
      if (kindOf(source.name) === 'word') {
        const docx = (await import('../../tools/office/docx')).parseDocx(bytes);
        const { docxToPdf } = await import('../../tools/office/docxPdf');
        pdf = await docxToPdf(docx, { pageNumbers: opts.pageNumbers, onProgress: (pages) => setProgress({ text: s.convertingPages.replace('{pages}', pages) }) });
        warnings = docx.warnings;
      } else {
        const book = (await import('../../tools/office/xlsx')).parseXlsx(bytes);
        const { xlsxToPdf } = await import('../../tools/office/xlsxPdf');
        const out = await xlsxToPdf(book, { gridlines: opts.gridlines, onProgress: (done, total) => setProgress({ text: s.convertingSheets.replace('{done}', done).replace('{total}', total) }) });
        pdf = out.bytes;
        warnings = out.truncated && !book.warnings.includes('truncated') ? [...book.warnings, 'truncated'] : book.warnings;
      }

      // A few thumbnails, drawn from the PDF itself, show what the conversion looks like. They are a bonus.
      let previews = [];
      let pages = 0;
      try {
        const { openPdf, closePdf, renderPage } = await import('../../tools/pdf/render');
        const doc = await openPdf(pdf);
        pages = doc.numPages;
        for (let i = 0; i < Math.min(PREVIEWS, doc.numPages); i++) previews.push((await renderPage(doc, i, { maxSize: 480 })).toDataURL('image/jpeg', 0.8));
        closePdf(doc);
      } catch (previewError) {
        console.error(previewError);
        previews = [];
      }

      setResult({ blob: new Blob([pdf], { type: 'application/pdf' }), name: `${source.name.replace(/\.[^.]+$/, '')}.pdf`, pages, warnings, previews });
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
    if (/\.(doc|xls)$/i.test(picked.name)) {
      setError(s.oldFormat);
      return;
    }
    if (!kindOf(picked.name)) {
      setError(s.notSupported);
      return;
    }
    setFile(picked);
    convert(picked, options);
  }

  const setOption = (key) => (event) => {
    const next = { ...options, [key]: event.target.checked };
    setOptions(next);
    convert(file, next);
  };
  const busy = progress !== null;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!file ? (
        <FileDrop onFiles={load} accept={ACCEPT} title={s.drop} hint={t.tool.drop.hint} formats={s.formats} icon={TbFileTypeDocx} error={error ?? undefined} />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {busy && (
              <p className="field-hint" role="status">
                {progress.reading ? s.reading : progress.text}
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
                      <img src={src} alt={s.pageAlt.replace('{n}', i + 1)} />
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
              {kindOf(file.name) === 'word' ? (
                <label className="check-field">
                  <input type="checkbox" checked={options.pageNumbers} disabled={busy} onChange={setOption('pageNumbers')} />
                  {s.pageNumbers}
                </label>
              ) : (
                <label className="check-field">
                  <input type="checkbox" checked={options.gridlines} disabled={busy} onChange={setOption('gridlines')} />
                  {s.gridlines}
                </label>
              )}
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

      <ToolFooter tool={TOOL} credits="office" how={s.how} faq={s.faq} />
    </section>
  );
}
