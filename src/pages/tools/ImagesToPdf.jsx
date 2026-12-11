import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TbArrowLeft, TbArrowRight, TbDownload, TbFilePlus, TbPhotoUp, TbRotate2, TbRotateClockwise2, TbTrash } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolHeader from '../../components/tool/ToolHeader';
import RelatedTools from '../../components/RelatedTools';
import { needsConversion, toBrowserImage } from '../../components/tool/browserImage';
import { IMAGE_ACCEPT } from '../../components/tool/useImageFiles';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import PageGrid from '../../tools/pdf/PageGrid';
import { yieldToMain } from '../../tools/yieldToMain';

const TOOL = tools.find((tool) => tool.id === 'images-to-pdf');

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp'];
const THUMB_SIZE = 240;
const MARGINS = { none: 0, small: 18, large: 42 };
const DEFAULT_OPTIONS = { pageSize: 'a4', orientation: 'auto', margin: 'small', fit: 'contain', compress: false };

let nextId = 1;
const newId = (prefix) => `${prefix}${nextId++}`;

async function thumbnail(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

function IconButton({ label, icon: Icon, onClick, disabled = false, danger = false }) {
  return (
    <button type="button" className={`icon-btn${danger ? ' icon-btn--danger' : ''}`} title={label} disabled={disabled} onClick={onClick}>
      <Icon aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </button>
  );
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);

export default function ImagesToPdf() {
  const { locale, t, to } = useI18n();
  const s = t.img2pdf;
  const p = t.pdf;
  useSeo({
    locale,
    ...pageMeta(locale, TOOL.id),
    basePath: TOOL.path,
    jsonLd: pageJsonLd(locale, TOOL.id),
  });

  const [sources, setSources] = useState({});
  const [pages, setPages] = useState([]);
  const [thumbs, setThumbs] = useState({});
  const [selected, setSelected] = useState(() => new Set());
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  async function addFiles(files) {
    setLoading(true);
    const failed = [];
    const added = [];
    for (const file of files) {
      await yieldToMain();
      const convert = needsConversion(file);
      if (!convert && !IMAGE_TYPES.includes(file.type)) {
        failed.push(fill(p.drop.invalid, { name: file.name }));
        continue;
      }
      try {
        const image = await toBrowserImage(file);
        const id = newId('i');
        const thumb = await thumbnail(image);
        setThumbs((current) => ({ ...current, [`${id}:0`]: thumb }));
        added.push({
          source: {
            id,
            name: file.name,
            kind: 'image',
            mime: image.type,
            photo: convert,
            bytes: new Uint8Array(await image.arrayBuffer()),
            color: '#72c506',
          },
          page: { key: newId('p'), sourceId: id, index: 0, rotation: 0 },
        });
      } catch (error) {
        console.error(error);
        failed.push(fill(p.drop.unreadable, { name: file.name }));
      }
    }
    setSources((current) => ({ ...current, ...Object.fromEntries(added.map(({ source }) => [source.id, source])) }));
    setPages((current) => [...current, ...added.map(({ page }) => page)]);
    setErrors(failed);
    setLoading(false);
  }

  const selectedKeys = () => pages.filter((page) => selected.has(page.key)).map((page) => page.key);
  const rotate = (keys, delta) =>
    setPages((current) =>
      current.map((page) => (keys.includes(page.key) ? { ...page, rotation: (page.rotation + delta + 360) % 360 } : page)),
    );
  const remove = (keys) => {
    setPages((current) => current.filter((page) => !keys.includes(page.key)));
    setSelected((current) => new Set([...current].filter((key) => !keys.includes(key))));
  };
  function move(delta) {
    setPages((current) => {
      const list = [...current];
      const isSel = (i) => selected.has(list[i].key);
      if (delta < 0) {
        for (let i = 1; i < list.length; i++) if (isSel(i) && !isSel(i - 1)) [list[i - 1], list[i]] = [list[i], list[i - 1]];
      } else {
        for (let i = list.length - 2; i >= 0; i--) if (isSel(i) && !isSel(i + 1)) [list[i], list[i + 1]] = [list[i + 1], list[i]];
      }
      return list;
    });
  }
  function reorder(keys, targetKey, side) {
    setPages((current) => {
      const moving = current.filter((page) => keys.includes(page.key));
      const rest = current.filter((page) => !keys.includes(page.key));
      const at = rest.findIndex((page) => page.key === targetKey) + (side === 'after' ? 1 : 0);
      return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
    });
  }
  const toggle = (page) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(page.key)) next.delete(page.key);
      else next.add(page.key);
      return next;
    });

  const setOption = (key) => (value) => setOptions((current) => ({ ...current, [key]: value }));

  async function download() {
    setBusy(true);
    setStatus(null);
    try {
      const { imagesToPdf } = await import('../../tools/pdf/images');
      const items = pages.map((page) => ({ ...sources[page.sourceId], rotation: page.rotation }));
      const name = `${pages.length === 1 ? sources[pages[0].sourceId].name.replace(/\.[^.]+$/, '') : 'images'}.pdf`;
      const bytes = await imagesToPdf(items, { ...options, margin: MARGINS[options.margin] });
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setStatus({ ok: fill(p.actions.done, { file: name }) });
    } catch (error) {
      console.error(error);
      setStatus({ error: p.actions.error });
    } finally {
      setBusy(false);
    }
  }

  const select = (key, label, values) => (
    <div className="field">
      <label htmlFor={`i2p-${key}`}>{label}</label>
      <select id={`i2p-${key}`} value={options[key]} onChange={(e) => setOption(key)(e.target.value)}>
        {values.map((value) => (
          <option key={value} value={value}>
            {s[key][value]}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {pages.length === 0 ? (
        <FileDrop
          onFiles={addFiles}
          accept={IMAGE_ACCEPT}
          multiple
          icon={TbPhotoUp}
          title={t.tool.drop.titleMultiple}
          hint={t.tool.drop.hint}
          formats={t.tool.drop.formats}
          cameraLabel={t.tool.drop.camera}
          busyLabel={loading ? p.drop.loading : undefined}
          error={errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            <div className="pdf-toolbar" role="toolbar" aria-label={p.toolbar.add}>
              <label className="social-btn pdf-toolbar__add" aria-busy={loading}>
                <TbFilePlus aria-hidden="true" /> {loading ? p.drop.loading : s.add}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  multiple
                  disabled={loading}
                  className="visually-hidden"
                  onChange={(event) => {
                    addFiles([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
              <IconButton label={p.toolbar.rotateLeft} icon={TbRotate2} disabled={!selected.size} onClick={() => rotate(selectedKeys(), -90)} />
              <IconButton label={p.toolbar.rotateRight} icon={TbRotateClockwise2} disabled={!selected.size} onClick={() => rotate(selectedKeys(), 90)} />
              <IconButton label={p.toolbar.moveLeft} icon={TbArrowLeft} disabled={!selected.size} onClick={() => move(-1)} />
              <IconButton label={p.toolbar.moveRight} icon={TbArrowRight} disabled={!selected.size} onClick={() => move(1)} />
              <IconButton label={p.toolbar.remove} icon={TbTrash} disabled={!selected.size} onClick={() => remove(selectedKeys())} danger />
              {selected.size > 0 && <span className="pdf-toolbar__count">{fill(p.toolbar.selected, { n: selected.size })}</span>}
            </div>
            <p className="field-hint">{s.hint}</p>
            {errors.length > 0 && (
              <p className="form-status form-status--error" role="alert">
                {errors.join(' ')}
              </p>
            )}
            <PageGrid
              pages={pages}
              sources={sources}
              thumbs={thumbs}
              selected={selected}
              onVisible={() => {}}
              onToggle={toggle}
              onRotate={(page) => rotate([page.key], 90)}
              onRemove={(page) => remove([page.key])}
              onReorder={reorder}
              onFiles={addFiles}
              onKeyDown={(event) => {
                if ((event.key === 'Delete' || event.key === 'Backspace') && selected.size) {
                  event.preventDefault();
                  remove(selectedKeys());
                }
              }}
              t={p}
            />
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.heading}</legend>
              {select('pageSize', s.pageSizeLabel, ['a4', 'letter', 'fit'])}
              {options.pageSize !== 'fit' && select('orientation', s.orientationLabel, ['auto', 'portrait', 'landscape'])}
              {select('margin', s.marginLabel, ['none', 'small', 'large'])}
              {options.pageSize !== 'fit' && select('fit', s.fitLabel, ['contain', 'cover'])}
              <label className="check-field">
                <input type="checkbox" checked={options.compress} onChange={(e) => setOption('compress')(e.target.checked)} />
                {s.compress}
              </label>
              <p className="field-hint">{s.compressHint}</p>
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={download} disabled={busy || !pages.length}>
                  <TbDownload aria-hidden="true" /> {busy ? p.actions.working : fill(s.download, { n: pages.length })}
                </button>
              </div>
              {status?.ok && (
                <p className="form-status form-status--ok-inline" role="status">
                  {status.ok}
                </p>
              )}
              {status?.error && (
                <p className="form-status form-status--error" role="alert">
                  {status.error}
                </p>
              )}
              <p className="field-hint">
                {s.more}{' '}
                <Link to={to('/pdf-tools')} className="link-normal">
                  {t.tools['pdf-tools'].name}
                </Link>
              </p>
            </fieldset>
          </div>
        </div>
      )}

      <p className="tool-feedback">
        <Link to={`${to('/feedback')}?tool=${TOOL.id}`} className="link-normal">
          {t.tool.feedbackLink}
        </Link>
      </p>
      <p className="tool-credits">
        {t.tool.credits}{' '}
        <a href="https://github.com/cantoo-scribe/pdf-lib" target="_blank" rel="noreferrer">
          pdf-lib
        </a>{' '}
        (MIT) ·{' '}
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
