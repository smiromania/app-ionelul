import { useState } from 'react';
import { TbDownload, TbFileZip, TbPackageExport, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { LEVELS, createZip, extract, gzip } from '../../tools/archive';
import { saveBlob } from '../../tools/files';
import { formatBytes } from '../../tools/image/codecs';
import { yieldToMain } from '../../tools/yieldToMain';

const TOOL = tools.find((tool) => tool.id === 'file-compressor');
const ARCHIVE_ACCEPT = '.zip,.gz,.tgz,application/zip,application/gzip';

let nextId = 1;

export default function FileCompressor() {
  const { locale, t } = useI18n();
  const s = t.archive;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('compress');
  const [files, setFiles] = useState([]);
  const [format, setFormat] = useState('zip');
  const [level, setLevel] = useState('normal');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useJobActivity(busy);
  const [result, setResult] = useState(null);
  const [archive, setArchive] = useState(null);
  const [error, setError] = useState(null);

  const total = files.reduce((sum, item) => sum + item.file.size, 0);
  const gzipBlocked = format === 'gzip' && files.length > 1;
  const base = name.trim() || (files.length === 1 ? files[0].file.name : 'archive');
  const ext = format === 'zip' ? '.zip' : '.gz';
  const archiveName = base.toLowerCase().endsWith(ext) ? base : base + ext;

  function addFiles(list) {
    setResult(null);
    setFiles((current) => [...current, ...list.map((file) => ({ id: nextId++, file }))]);
  }

  async function compress() {
    setBusy(true);
    setError(null);
    try {
      const inputs = [];
      for (const { file } of files) {
        await yieldToMain();
        inputs.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
      }
      const bytes = format === 'zip' ? await createZip(inputs, LEVELS[level]) : await gzip(inputs[0].bytes);
      saveBlob(new Blob([bytes], { type: format === 'zip' ? 'application/zip' : 'application/gzip' }), archiveName);
      setResult({ in: total, out: bytes.length });
    } catch (err) {
      console.error(err);
      setError(s.error);
    } finally {
      setBusy(false);
    }
  }

  async function open([file]) {
    setBusy(true);
    setError(null);
    setArchive(null);
    try {
      const entries = await extract(new Uint8Array(await file.arrayBuffer()), file.name);
      setArchive({ name: file.name, entries });
    } catch {
      setError(s.invalid);
    } finally {
      setBusy(false);
    }
  }

  const saveEntry = (entry) => saveBlob(new Blob([entry.bytes]), entry.name.split('/').pop());

  async function saveAll() {
    for (const entry of archive.entries) {
      saveEntry(entry);
      // Browsers drop downloads started in the same instant.
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  const smaller = result && result.out < result.in;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented scan-modes" role="tablist" aria-label={s.modeLabel}>
            {['compress', 'extract'].map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                className={mode === id ? 'active' : ''}
                onClick={() => {
                  setMode(id);
                  setError(null);
                }}
              >
                {s.modes[id]}
              </button>
            ))}
          </div>

          {mode === 'compress' ? (
            <>
              <FileDrop onFiles={addFiles} multiple icon={TbFileZip} title={s.drop.title} hint={s.drop.hint} formats={s.drop.formats} />
              {files.length > 0 && (
                <>
                  <ul className="ck-files">
                    {files.map((item) => (
                      <li key={item.id} className="panel-group">
                        <div className="ck-file__head">
                          <strong>{item.file.name}</strong>
                          <span className="field-hint">{formatBytes(item.file.size)}</span>
                          <button
                            type="button"
                            className="pdf-file__remove"
                            title={s.remove}
                            onClick={() => {
                              setResult(null);
                              setFiles((list) => list.filter((other) => other.id !== item.id));
                            }}
                          >
                            <TbX aria-hidden="true" />
                            <span className="visually-hidden">{s.remove}</span>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="field-hint">{s.total.replace('{n}', files.length).replace('{size}', formatBytes(total))}</p>
                </>
              )}
            </>
          ) : (
            <>
              <FileDrop
                onFiles={open}
                accept={ARCHIVE_ACCEPT}
                icon={TbPackageExport}
                title={s.dropArchive.title}
                hint={s.dropArchive.hint}
                formats={s.dropArchive.formats}
                busyLabel={busy ? s.working : undefined}
              />
              {archive && (
                <>
                  <p className="field-hint" role="status">
                    {s.entries.replace('{name}', archive.name).replace('{n}', archive.entries.length)}
                  </p>
                  <ul className="ck-files">
                    {archive.entries.map((entry) => (
                      <li key={entry.name} className="panel-group">
                        <div className="ck-file__head">
                          <strong>{entry.name}</strong>
                          <span className="field-hint">{formatBytes(entry.bytes.length)}</span>
                          <button type="button" className="social-btn" onClick={() => saveEntry(entry)}>
                            <TbDownload aria-hidden="true" /> {s.download}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          {error && (
            <p className="form-status form-status--error" role="alert">
              {error}
            </p>
          )}
        </div>

        <aside className="bgr-panel">
          {mode === 'compress' ? (
            <div className="panel-group">
              <div className="field">
                <label htmlFor="ar-format">{s.format}</label>
                <select id="ar-format" value={format} onChange={(e) => {
                    setFormat(e.target.value);
                    setResult(null);
                  }}>
                  <option value="zip">{s.formats.zip}</option>
                  <option value="gzip">{s.formats.gzip}</option>
                </select>
                {gzipBlocked && <small className="field-hint">{s.gzipOne}</small>}
              </div>
              {format === 'zip' && (
                <div className="field">
                  <span id="ar-level">{s.level}</span>
                  <div className="segmented" role="radiogroup" aria-labelledby="ar-level">
                    {Object.keys(LEVELS).map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={level === id}
                        className={level === id ? 'active' : ''}
                        onClick={() => {
                          setLevel(id);
                          setResult(null);
                        }}
                      >
                        {s.levels[id]}
                      </button>
                    ))}
                  </div>
                  <small className="field-hint">{s.levelHint}</small>
                </div>
              )}
              <div className="field">
                <label htmlFor="ar-name">{s.name}</label>
                <input id="ar-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={archiveName} autoComplete="off" />
              </div>
              <button type="button" className="contact-btn" onClick={compress} disabled={!files.length || gzipBlocked || busy}>
                <TbFileZip aria-hidden="true" /> {busy ? s.working : s.compress}
              </button>
              {result && (
                <p className="field-hint" role="status">
                  {s.result.replace('{in}', formatBytes(result.in)).replace('{out}', formatBytes(result.out))}{' '}
                  {smaller ? s.saved.replace('{pct}', Math.round((1 - result.out / result.in) * 100)) : s.notSmaller}
                </p>
              )}
            </div>
          ) : (
            archive &&
            archive.entries.length > 1 && (
              <div className="panel-group">
                <button type="button" className="contact-btn" onClick={saveAll}>
                  <TbDownload aria-hidden="true" /> {s.downloadAll.replace('{n}', archive.entries.length)}
                </button>
              </div>
            )
          )}
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="fflate" how={s.how} faq={s.faq} />
    </section>
  );
}
