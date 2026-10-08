import { TbAlertTriangle, TbDownload, TbFileZip, TbLoader2, TbPhotoPlus, TbTrash, TbX } from 'react-icons/tb';
import { formatBytes } from './codecs';

/**
 * The files in an image batch: dimensions and size before -> after, status,
 * per-file download/remove, and the batch totals with "download all".
 *
 * @param {object} props
 * @param {ReturnType<import('./useImageBatch').default>} props.batch
 * @param {string} props.accept
 * @param {object} props.t    Strings: t.imageTools.list
 * @param {string} props.zipName
 * @param {(item) => import('react').ReactNode} [props.extra]  Per-row extra controls.
 * @param {boolean} [props.showSavings]  Size change in %; meaningless for format conversion
 *   (an SVG of a few hundred bytes becomes a much bigger bitmap), so the converter turns it off.
 */
export default function ImageBatchList({ batch, accept, t, zipName, extra, showSavings = true }) {
  const s = t.imageTools.list;
  const { items, totals, busy } = batch;
  const saved = totals.before ? Math.round((1 - totals.after / totals.before) * 100) : 0;
  const ready = items.filter((item) => item.result).length;

  return (
    <div className="img-batch">
      <div className="img-batch__head">
        <label className="social-btn pdf-toolbar__add" aria-busy={batch.loading}>
          <TbPhotoPlus aria-hidden="true" /> {batch.loading ? s.adding : s.add}
          <input
            type="file"
            accept={accept}
            multiple
            disabled={batch.loading}
            className="visually-hidden"
            onChange={(event) => {
              batch.addFiles([...event.target.files]);
              event.target.value = '';
            }}
          />
        </label>
        <button type="button" className="text-btn" onClick={batch.clear}>
          <TbTrash aria-hidden="true" /> {s.clear}
        </button>
      </div>

      {batch.errors.length > 0 && (
        <p className="form-status form-status--error" role="alert">
          {batch.errors.join(' ')}
        </p>
      )}

      <ul className="img-batch__list">
        {items.map((item) => {
          const result = item.result;
          const change = result ? Math.round((1 - result.bytes.length / item.size) * 100) : null;
          const selected = batch.selected?.id === item.id;
          return (
            <li key={item.id} className={`img-row${selected ? ' img-row--selected' : ''}`}>
              <button type="button" className="img-row__main" onClick={() => batch.setSelectedId(item.id)} aria-pressed={selected}>
                <img src={item.thumb} alt="" className="img-row__thumb" />
                <span className="img-row__info">
                  <span className="img-row__name" title={item.name}>
                    {item.name}
                  </span>
                  <span className="img-row__meta">
                    {item.width}×{item.height} · {formatBytes(item.size)}
                    {result && (
                      <>
                        {' → '}
                        {result.width}×{result.height} · <strong>{formatBytes(result.bytes.length)}</strong>
                        {showSavings && (
                          <>
                            {' '}
                            <span className={change >= 0 ? 'img-row__saved' : 'img-row__grew'}>
                              {change >= 0 ? `−${change}%` : `+${-change}%`}
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </span>
                </span>
              </button>
              <span className="img-row__actions">
                {item.status === 'working' || (item.status === 'pending' && !result) ? (
                  <TbLoader2 className="spin" aria-label={s.working} />
                ) : item.status === 'error' ? (
                  <TbAlertTriangle className="img-row__error" aria-label={s.error} title={item.error} />
                ) : null}
                {extra?.(item)}
                <button type="button" className="icon-btn" title={s.download} disabled={!result} onClick={() => batch.downloadOne(item)}>
                  <TbDownload aria-hidden="true" />
                  <span className="visually-hidden">{s.download}</span>
                </button>
                <button type="button" className="icon-btn icon-btn--danger" title={s.remove} onClick={() => batch.remove(item.id)}>
                  <TbX aria-hidden="true" />
                  <span className="visually-hidden">{s.remove}</span>
                </button>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="img-batch__foot">
        <span className="field-hint" role="status" aria-live="polite">
          {busy
            ? s.processing
            : totals.before && showSavings
              ? `${s.total}: ${formatBytes(totals.before)} → ${formatBytes(totals.after)} (${saved >= 0 ? `−${saved}` : `+${-saved}`}%)`
              : ''}
        </span>
        <button type="button" className="contact-btn" disabled={!ready || busy} onClick={() => batch.downloadAll(zipName)}>
          {ready > 1 ? <TbFileZip aria-hidden="true" /> : <TbDownload aria-hidden="true" />}{' '}
          {ready > 1 ? s.downloadAll.replace('{n}', ready) : s.downloadOne}
        </button>
      </div>
    </div>
  );
}
