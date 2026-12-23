import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { TbCircleCheck, TbCircleX, TbClipboardCopy, TbDownload, TbFileUpload, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { ALGORITHMS, LENGTH_HINT, hashBlob, isChecksumFile, parseChecksumFile } from '../../tools/checksum';
import { copyText, readTextFile, saveText } from '../../tools/files';

const TOOL = tools.find((tool) => tool.id === 'file-checksum');
const DEFAULT_ALGOS = ['md5', 'sha1', 'sha256', 'sha512'];
const SUM_NAMES = { md5: 'MD5SUMS', sha1: 'SHA1SUMS', sha256: 'SHA256SUMS', sha384: 'SHA384SUMS', sha512: 'SHA512SUMS', sha3: 'SHA3-256SUMS', blake3: 'B3SUMS', crc32: 'CRC32SUMS', xxh64: 'XXH64SUMS' };

let nextId = 1;

function formatBytes(bytes, locale) {
  const nf = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 });
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${nf.format(v)} ${units[i]}`;
}

export default function FileChecksum() {
  const { locale, t } = useI18n();
  const s = t.checksum;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('files');
  const [algos, setAlgos] = useState(DEFAULT_ALGOS);
  const [items, setItems] = useState([]);
  useJobActivity(items.some((item) => item.busy));
  const [expected, setExpected] = useState(new Map());
  const [compare, setCompare] = useState('');
  const [text, setText] = useState('');
  const [textHashes, setTextHashes] = useState({});
  const [exportAlgo, setExportAlgo] = useState('sha256');
  const [notice, setNotice] = useState(null);

  // The hashing loop reads these refs, kept in step with state by the handlers.
  const itemsRef = useRef([]);
  const algosRef = useRef(DEFAULT_ALGOS);
  const doneRef = useRef(new Map());
  const running = useRef(false);

  const update = (id, patch) =>
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item)));

  async function pump() {
    if (running.current) return;
    running.current = true;
    try {
      for (;;) {
        const wanted = algosRef.current;
        const next = itemsRef.current.find((item) => {
          const done = doneRef.current.get(item.id);
          return done && wanted.some((a) => !done.has(a));
        });
        if (!next) break;
        const done = doneRef.current.get(next.id);
        const missing = wanted.filter((a) => !done.has(a));
        missing.forEach((a) => done.add(a));
        update(next.id, { busy: true, progress: 0 });
        try {
          const hashes = await hashBlob(next.file, missing, (bytes) => update(next.id, { progress: next.file.size ? bytes / next.file.size : 1 }));
          update(next.id, (item) => ({ busy: false, hashes: { ...item.hashes, ...hashes } }));
        } catch (error) {
          console.error(error);
          update(next.id, { busy: false, error: true });
        }
      }
    } finally {
      running.current = false;
    }
  }

  async function addFiles(files) {
    const sums = files.filter(isChecksumFile);
    const data = files.filter((f) => !isChecksumFile(f));
    if (sums.length) {
      const merged = new Map(expected);
      for (const file of sums) for (const [name, hash] of parseChecksumFile(await readTextFile(file), { sfv: /\.sfv$/i.test(file.name) })) merged.set(name, hash);
      setExpected(merged);
    }
    if (!data.length) return;
    const added = data.map((file) => ({ id: nextId++, file, hashes: {}, busy: false, progress: 0 }));
    added.forEach((item) => doneRef.current.set(item.id, new Set()));
    itemsRef.current = [...itemsRef.current, ...added];
    setItems(itemsRef.current);
    pump();
  }

  function remove(id) {
    itemsRef.current = itemsRef.current.filter((item) => item.id !== id);
    doneRef.current.delete(id);
    setItems((list) => list.filter((item) => item.id !== id));
  }

  function toggleAlgo(id) {
    const next = algos.includes(id) ? algos.filter((a) => a !== id) : Object.keys(ALGORITHMS).filter((a) => a === id || algos.includes(a));
    algosRef.current = next;
    setAlgos(next);
    if (!next.includes(exportAlgo) && next.length) setExportAlgo(next.includes('sha256') ? 'sha256' : next[0]);
    pump();
  }

  // Text mode: hash as you type (deferred, so typing stays smooth).
  const deferredText = useDeferredValue(text);
  useEffect(() => {
    if (mode !== 'text') return undefined;
    let cancelled = false;
    hashBlob(new Blob([deferredText]), algos).then((hashes) => {
      if (!cancelled) setTextHashes(hashes);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, deferredText, algos]);

  const flash = async (value) => {
    setNotice((await copyText(value)) ? t.textCommon.copied : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2000);
  };

  const needle = compare.trim().toLowerCase().replace(/^0x/, '').replace(/\s+/g, '');
  const validNeedle = /^[a-f\d]{8,128}$/.test(needle);
  const matches = [];
  if (validNeedle) {
    const sources = mode === 'files' ? items.map((item) => [item.file.name, item.hashes]) : [[s.textTab, textHashes]];
    for (const [name, hashes] of sources) for (const [algo, hash] of Object.entries(hashes)) if (hash === needle) matches.push([name, algo]);
  }
  const allHashed = items.every((item) => !item.busy && algos.every((a) => item.hashes[a]));

  function hashRows(hashes, file) {
    const want = file ? expected.get(file.name) : null;
    return (
      <dl className="ck-hashes">
        {algos.map((algo) => {
          const hash = hashes[algo];
          const verified = want && hash && want.length === hash.length ? want === hash : null;
          const hit = validNeedle && hash === needle;
          return (
            <div key={algo} className={`ck-row${hit ? ' ck-row--match' : ''}`}>
              <dt>{ALGORITHMS[algo].label}</dt>
              <dd>
                <code>{hash ?? '…'}</code>
                {verified != null && (
                  <span className={verified ? 'ck-ok' : 'ck-bad'} title={verified ? s.verified : s.mismatch}>
                    {verified ? <TbCircleCheck aria-hidden="true" /> : <TbCircleX aria-hidden="true" />}
                    <span className="visually-hidden">{verified ? s.verified : s.mismatch}</span>
                  </span>
                )}
                {hash && (
                  <button type="button" className="icon-btn ck-copy" title={t.textCommon.copy} onClick={() => flash(hash)}>
                    <TbClipboardCopy aria-hidden="true" />
                    <span className="visually-hidden">{t.textCommon.copy}</span>
                  </button>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented scan-modes" role="tablist" aria-label={s.modeLabel}>
            {['files', 'text'].map((id) => (
              <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>
                {id === 'files' ? s.filesTab : s.textTab}
              </button>
            ))}
          </div>

          {mode === 'files' ? (
            <>
              <FileDrop onFiles={addFiles} multiple icon={TbFileUpload} title={s.drop.title} hint={s.drop.hint} formats={s.drop.formats} />
              {expected.size > 0 && <p className="field-hint">{s.sumsLoaded.replace('{n}', expected.size)}</p>}
              <ul className="ck-files">
                {items.map((item) => (
                  <li key={item.id} className="panel-group">
                    <div className="ck-file__head">
                      <strong>{item.file.name}</strong>
                      <span className="field-hint">{formatBytes(item.file.size, locale)}</span>
                      <button type="button" className="pdf-file__remove" title={s.remove} onClick={() => remove(item.id)}>
                        <TbX aria-hidden="true" />
                        <span className="visually-hidden">{s.remove}</span>
                      </button>
                    </div>
                    {item.busy && (
                      <div className="wc-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.progress * 100)}>
                        <span style={{ width: `${item.progress * 100}%` }} />
                      </div>
                    )}
                    {item.error ? <p className="form-status form-status--error">{s.readError}</p> : hashRows(item.hashes, item.file)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="ck-text">{s.textLabel}</label>
                <textarea id="ck-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
                <small className="field-hint">{s.textHint}</small>
              </div>
              <div className="panel-group">
                {hashRows(textHashes)}
              </div>
            </>
          )}
          {notice && (
            <p className="field-hint" role="status">
              {notice}
            </p>
          )}
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <div className="field">
              <label htmlFor="ck-compare">{s.compare}</label>
              <input id="ck-compare" value={compare} onChange={(e) => setCompare(e.target.value)} placeholder={s.comparePlaceholder} spellCheck={false} autoComplete="off" />
              {compare.trim() && !validNeedle && <small className="field-hint">{s.notHash}</small>}
            </div>
            {validNeedle &&
              (matches.length ? (
                <p className="qr-scan qr-scan--ok" role="status">
                  <TbCircleCheck aria-hidden="true" /> {s.match.replace('{name}', matches[0][0]).replace('{algo}', ALGORITHMS[matches[0][1]].label)}
                </p>
              ) : (
                <p className="qr-scan qr-scan--fail" role="status">
                  <TbCircleX aria-hidden="true" />
                  {(mode === 'files' ? allHashed : true) ? s.noMatch : s.waiting}
                  {LENGTH_HINT[needle.length] && !LENGTH_HINT[needle.length].some((a) => algos.includes(a)) && (
                    <> {s.enableAlgo.replace('{algo}', LENGTH_HINT[needle.length].map((a) => ALGORITHMS[a].label).join(' / '))}</>
                  )}
                </p>
              ))}
          </div>

          <fieldset className="panel-group">
            <legend>{s.algorithms}</legend>
            <div className="ck-algos">
              {Object.entries(ALGORITHMS).map(([id, { label }]) => (
                <label key={id} className="check-field">
                  <input type="checkbox" checked={algos.includes(id)} onChange={() => toggleAlgo(id)} />
                  {label}
                </label>
              ))}
            </div>
            <small className="field-hint">{s.algoHint}</small>
          </fieldset>

          {mode === 'files' && items.length > 0 && algos.length > 0 && (
            <div className="panel-group">
              <div className="field">
                <label htmlFor="ck-export">{s.exportLabel}</label>
                <select id="ck-export" value={exportAlgo} onChange={(e) => setExportAlgo(e.target.value)}>
                  {algos.map((a) => (
                    <option key={a} value={a}>
                      {ALGORITHMS[a].label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="social-btn"
                disabled={!allHashed}
                onClick={() =>
                  saveText(items.map((item) => `${item.hashes[exportAlgo]}  ${item.file.name}`).join('\n') + '\n', SUM_NAMES[exportAlgo])
                }
              >
                <TbDownload aria-hidden="true" /> {s.export.replace('{name}', SUM_NAMES[exportAlgo])}
              </button>
            </div>
          )}
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="hashwasm" how={s.how} faq={s.faq} />
    </section>
  );
}
