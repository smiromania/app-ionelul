import { useMemo, useState } from 'react';
import { TbDownload, TbFileTypePdf, TbRefresh } from 'react-icons/tb';
import { Link } from 'react-router-dom';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob, saveText } from '../../tools/files';
import { buildSheets, buildXlsx, toCsv } from '../../tools/pdf/sheets';

const TOOL = tools.find((tool) => tool.id === 'pdf-to-excel');
const MAX_MB = 100;
const PREVIEW_ROWS = 40;
const PREVIEW_COLS = 12;
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function PdfToExcel() {
  const { locale, t, to } = useI18n();
  const s = t.pdfToExcel;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [file, setFile] = useState(null);
  const [extracted, setExtracted] = useState(null); // { pages, hasText }
  const [progress, setProgress] = useState(null); // { done, total } or { reading: true }
  useJobActivity(progress !== null);
  const [error, setError] = useState(null);
  const [needPassword, setNeedPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [options, setOptions] = useState({ layout: 'page', text: true, numbers: 'auto', delimiter: ',' });
  const [selected, setSelected] = useState(0);
  const set = (key) => (event) => {
    setOptions((old) => ({ ...old, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
    setSelected(0);
  };

  async function run(source, pass) {
    setError(null);
    setNeedPassword(false);
    setExtracted(null);
    setProgress({ reading: true });
    try {
      const { extractTables } = await import('../../tools/pdf/toExcel');
      const { PasswordError } = await import('../../tools/pdf/render');
      try {
        setExtracted(await extractTables(new Uint8Array(await source.arrayBuffer()), { password: pass, onProgress: (done, total) => setProgress({ done, total }) }));
      } catch (failure) {
        if (failure instanceof PasswordError) {
          setNeedPassword(true);
          if (failure.incorrect) setError(s.wrongPassword);
        } else throw failure;
      }
    } catch (failure) {
      console.error(failure);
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
    if (picked.type !== 'application/pdf' && !/\.pdf$/i.test(picked.name)) {
      setError(s.notPdf);
      return;
    }
    setFile(picked);
    run(picked, undefined);
  }

  const sheets = useMemo(() => {
    if (!extracted?.hasText) return [];
    return buildSheets(extracted.pages, options.layout, options, { page: s.sheetPage, table: s.sheetTable });
  }, [extracted, options, s.sheetPage, s.sheetTable]);
  const sheet = sheets[Math.min(selected, sheets.length - 1)];
  const base = file?.name.replace(/\.[^.]+$/, '') ?? 'tables';
  const busy = progress !== null;

  const downloadXlsx = () => saveBlob(new Blob([buildXlsx(sheets)], { type: XLSX_TYPE }), `${base}.xlsx`);
  const downloadCsv = () =>
    saveText(toCsv(sheet.rows, options.delimiter === 'tab' ? '\t' : options.delimiter), `${base}-${selected + 1}.csv`, 'text/csv');

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {!file ? (
        <FileDrop onFiles={load} accept="application/pdf,.pdf" title={s.drop} hint={t.tool.drop.hint} formats={s.formats} icon={TbFileTypePdf} error={error ?? undefined} />
      ) : (
        <div className="bgr-workspace">
          <div className="pdf-main">
            {busy && (
              <p className="field-hint" role="status">
                {progress.reading ? s.reading : s.extracting.replace('{done}', progress.done).replace('{total}', progress.total)}
              </p>
            )}
            {needPassword && (
              <form
                className="panel-group"
                onSubmit={(event) => {
                  event.preventDefault();
                  run(file, password);
                }}
              >
                <div className="field">
                  <label htmlFor="px-pass">{s.passwordLabel}</label>
                  <input id="px-pass" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" />
                </div>
                <button type="submit" className="contact-btn">
                  {s.unlock}
                </button>
              </form>
            )}
            {error && (
              <p className="form-status form-status--error" role="alert">
                {error}
              </p>
            )}
            {extracted && !extracted.hasText && (
              <p className="form-status form-status--error" role="alert">
                {s.noText}{' '}
                <Link to={to('/ocr')} className="link-normal">
                  {s.ocrLink}
                </Link>
              </p>
            )}
            {extracted?.hasText && sheets.length === 0 && (
              <p className="form-status form-status--error" role="alert">
                {s.noTables}
              </p>
            )}
            {sheet && (
              <div className="field">
                <label htmlFor="px-sheet">{s.previewSheet}</label>
                <select id="px-sheet" value={Math.min(selected, sheets.length - 1)} onChange={(event) => setSelected(Number(event.target.value))}>
                  {sheets.map((item, i) => (
                    <option key={i} value={i}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <div className="px-table-wrap">
                  <table className="px-table">
                    <tbody>
                      {sheet.rows.slice(0, PREVIEW_ROWS).map((row, r) => (
                        <tr key={r}>
                          {row.slice(0, PREVIEW_COLS).map((cell, c) => (
                            <td key={c} className={typeof cell === 'number' ? 'px-num' : undefined}>
                              {String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {(sheet.rows.length > PREVIEW_ROWS || sheet.rows.some((row) => row.length > PREVIEW_COLS)) && <small className="field-hint">{s.previewCut.replace('{rows}', PREVIEW_ROWS).replace('{cols}', PREVIEW_COLS)}</small>}
              </div>
            )}
          </div>

          <aside className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.options}</legend>
              <p className="field-hint">{file.name}</p>
              <div className="field">
                <label htmlFor="px-layout">{s.layout}</label>
                <select id="px-layout" value={options.layout} onChange={set('layout')} disabled={busy}>
                  <option value="page">{s.layouts.page}</option>
                  <option value="table">{s.layouts.table}</option>
                </select>
              </div>
              {options.layout === 'page' && (
                <label className="check-field">
                  <input type="checkbox" checked={options.text} onChange={set('text')} disabled={busy} />
                  {s.includeText}
                </label>
              )}
              <div className="field">
                <label htmlFor="px-numbers">{s.numbers}</label>
                <select id="px-numbers" value={options.numbers} onChange={set('numbers')} disabled={busy}>
                  {['auto', 'comma', 'dot', 'text'].map((id) => (
                    <option key={id} value={id}>
                      {s.numberModes[id]}
                    </option>
                  ))}
                </select>
              </div>
              {sheets.length > 0 && (
                <>
                  <p className="field-hint">{s.summary.replace('{sheets}', sheets.length).replace('{rows}', sheets.reduce((sum, item) => sum + item.rows.length, 0))}</p>
                  <div className="tool-actions">
                    <button type="button" className="contact-btn" onClick={downloadXlsx}>
                      <TbDownload aria-hidden="true" /> {s.downloadXlsx}
                    </button>
                  </div>
                  <div className="field">
                    <label htmlFor="px-delim">{s.delimiter}</label>
                    <select id="px-delim" value={options.delimiter} onChange={set('delimiter')}>
                      <option value=",">{s.delimiters.comma}</option>
                      <option value=";">{s.delimiters.semicolon}</option>
                      <option value="tab">{s.delimiters.tab}</option>
                    </select>
                  </div>
                  <button type="button" className="social-btn" onClick={downloadCsv}>
                    <TbDownload aria-hidden="true" /> {s.downloadCsv}
                  </button>
                </>
              )}
              <button
                type="button"
                className="text-btn"
                disabled={busy}
                onClick={() => {
                  setFile(null);
                  setExtracted(null);
                  setError(null);
                  setNeedPassword(false);
                  setPassword('');
                }}
              >
                <TbRefresh aria-hidden="true" /> {s.another}
              </button>
              <p className="field-hint">{s.privacy}</p>
            </fieldset>
          </aside>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="pdfjs" how={s.how} faq={s.faq} />
    </section>
  );
}
