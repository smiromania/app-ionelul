import { useState } from 'react';
import { TbAlertTriangle, TbDownload, TbFileZip, TbMapPin, TbPhotoPlus, TbShieldCheck, TbX } from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { CONVERTED_ACCEPT, needsConversion, toBrowserImage } from '../../components/tool/browserImage';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { yieldToMain } from '../../tools/yieldToMain';

const TOOL = tools.find((tool) => tool.id === 'image-metadata');
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/tiff', 'image/gif', ...CONVERTED_ACCEPT].join(',');

/** Tags shown in each section, in order. Everything else lands in "All tags". */
const SECTIONS = {
  camera: ['Make', 'Model', 'LensMake', 'LensModel', 'SerialNumber', 'BodySerialNumber', 'LensSerialNumber', 'Software'],
  capture: ['ExposureTime', 'FNumber', 'ISO', 'FocalLength', 'FocalLengthIn35mmFormat', 'Flash', 'ExposureProgram', 'MeteringMode', 'WhiteBalance', 'ExposureCompensation'],
  dates: ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'OffsetTimeOriginal'],
  image: ['ImageWidth', 'ImageHeight', 'ExifImageWidth', 'ExifImageHeight', 'Orientation', 'ColorSpace', 'XResolution', 'YResolution', 'BitDepth', 'ProfileDescription'],
  author: ['Artist', 'Copyright', 'Author', 'Creator', 'Rights', 'creator', 'rights', 'By-line', 'CopyrightNotice', 'ImageDescription', 'UserComment', 'Comment', 'Title', 'title', 'description', 'Keywords', 'subject'],
};
/** Tags that identify a person, a device or a place. */
const SENSITIVE = {
  gps: ['latitude', 'longitude', 'GPSLatitude'],
  serial: ['SerialNumber', 'BodySerialNumber', 'LensSerialNumber', 'InternalSerialNumber'],
  author: ['Artist', 'Copyright', 'Author', 'Creator', 'creator', 'By-line', 'OwnerName', 'CameraOwnerName'],
  date: ['DateTimeOriginal', 'CreateDate'],
  device: ['Make', 'Model', 'Software'],
};

let nextId = 1;

function formatValue(key, value, locale) {
  if (value == null) return '';
  if (value instanceof Date) return value.toLocaleString(intlLocale(locale));
  if (key === 'ExposureTime' && typeof value === 'number') return value < 1 ? `1/${Math.round(1 / value)} s` : `${value} s`;
  if (key === 'FNumber' && typeof value === 'number') return `f/${value}`;
  if (/FocalLength/.test(key) && typeof value === 'number') return `${value} mm`;
  if (Array.isArray(value)) return value.map((v) => formatValue('', v, locale)).join(', ');
  if (value instanceof Uint8Array || ArrayBuffer.isView(value)) return `(${value.length} bytes)`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function readMetadata(file) {
  const exifr = (await import('exifr')).default;
  const tags =
    (await exifr.parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      xmp: true,
      icc: true,
      iptc: true,
      jfif: true,
      ihdr: true,
      makerNote: false,
      userComment: true,
      translateValues: true,
      reviveValues: true,
      mergeOutput: true,
    }).catch(() => null)) ?? {};
  const orientation = (await exifr.orientation(file).catch(() => null)) ?? 1;
  return { tags, orientation };
}

export default function ImageMetadata() {
  const { locale, t } = useI18n();
  const s = t.metadata;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [items, setItems] = useState([]); // { id, file, name, tags, orientation, thumb }
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  async function addFiles(files) {
    setLoading(true);
    const added = [];
    const failed = [];
    for (const file of files) {
      await yieldToMain();
      try {
        const { tags, orientation } = await readMetadata(file);
        const preview = needsConversion(file) ? await toBrowserImage(file) : file;
        added.push({ id: nextId++, file, name: file.name, tags, orientation, thumb: URL.createObjectURL(preview) });
      } catch (error) {
        console.error(error);
        failed.push(t.imageTools.invalid.replace('{name}', file.name));
      }
    }
    setItems((current) => [...current, ...added]);
    setSelectedId((current) => current ?? added[0]?.id ?? null);
    setErrors(failed);
    setLoading(false);
  }

  /** Cleaned copy: lossless for JPEG/PNG/WebP, re-encoded as JPEG otherwise. */
  async function clean(item) {
    const { stripMetadata } = await import('../../tools/metadata/strip');
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    const stripped = stripMetadata(bytes, { orientation: item.orientation });
    if (stripped) {
      return { bytes: stripped, name: item.name.replace(/(\.[^.]+)?$/, '-clean$1'), type: item.file.type || 'image/jpeg' };
    }
    // HEIC, AVIF, TIFF...: draw the pixels and save a fresh JPEG with no metadata.
    const source = needsConversion(item.file) ? await toBrowserImage(item.file) : item.file;
    const bitmap = await createImageBitmap(source);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), name: item.name.replace(/(\.[^.]+)?$/, '-clean.jpg'), type: 'image/jpeg' };
  }

  function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function downloadClean(item) {
    setBusy(true);
    try {
      const out = await clean(item);
      save(new Blob([out.bytes], { type: out.type }), out.name);
    } finally {
      setBusy(false);
    }
  }

  async function downloadAll() {
    setBusy(true);
    try {
      const { zipSync } = await import('fflate');
      const files = {};
      for (const item of items) {
        await yieldToMain();
        const out = await clean(item);
        let name = out.name;
        for (let n = 2; files[name]; n++) name = out.name.replace(/(\.[^.]+)$/, `-${n}$1`);
        files[name] = [out.bytes, { level: 0 }];
      }
      save(new Blob([zipSync(files)], { type: 'application/zip' }), 'images-clean.zip');
    } finally {
      setBusy(false);
    }
  }

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const tags = selected?.tags ?? {};
  const has = (keys) => keys.some((key) => tags[key] != null && tags[key] !== '');
  const findings = Object.keys(SENSITIVE).filter((key) => has(SENSITIVE[key]));
  const lat = tags.latitude;
  const lon = tags.longitude;
  const shown = new Set(Object.values(SECTIONS).flat());
  const otherKeys = Object.keys(tags).filter((key) => !shown.has(key) && !/^GPS|latitude|longitude/.test(key));

  const section = (key) => {
    const rows = SECTIONS[key].filter((tag) => tags[tag] != null && tags[tag] !== '');
    if (!rows.length) return null;
    return (
      <div className="meta-section" key={key}>
        <h3>{s.sections[key]}</h3>
        <dl>
          {rows.map((tag) => (
            <div key={tag} className="meta-row">
              <dt>{s.tagNames[tag] ?? tag}</dt>
              <dd>{formatValue(tag, tags[tag], locale)}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  };

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      {items.length === 0 ? (
        <FileDrop
          onFiles={addFiles}
          accept={ACCEPT}
          multiple
          icon={TbPhotoPlus}
          title={t.tool.drop.titleMultiple}
          hint={t.tool.drop.hint}
          formats={s.formats}
          busyLabel={loading ? t.imageTools.list.adding : undefined}
          error={errors.join(' ') || undefined}
        />
      ) : (
        <div className="bgr-workspace pdf-workspace">
          <div className="pdf-main">
            <div className="ocr-files">
              {items.map((item) => (
                <div key={item.id} className={`ocr-file${item.id === selectedId ? ' ocr-file--selected' : ''}`}>
                  <button type="button" className="ocr-file__name" onClick={() => setSelectedId(item.id)} aria-pressed={item.id === selectedId}>
                    {item.name}
                  </button>
                  <button
                    type="button"
                    className="pdf-file__remove"
                    title={s.remove}
                    onClick={() => {
                      URL.revokeObjectURL(item.thumb);
                      setItems((current) => current.filter((i) => i.id !== item.id));
                      if (selectedId === item.id) setSelectedId(null);
                    }}
                  >
                    <TbX aria-hidden="true" />
                    <span className="visually-hidden">{s.remove}</span>
                  </button>
                </div>
              ))}
              <label className="social-btn pdf-toolbar__add">
                <TbPhotoPlus aria-hidden="true" /> {t.imageTools.list.add}
                <input
                  type="file"
                  accept={ACCEPT}
                  multiple
                  className="visually-hidden"
                  onChange={(event) => {
                    addFiles([...event.target.files]);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>

            {selected && (
              <div className="meta-view">
                <img src={selected.thumb} alt="" className="meta-thumb" />
                <div className="meta-details">
                  {findings.length ? (
                    <div className="qr-scan qr-scan--fail meta-findings" role="status">
                      <TbAlertTriangle aria-hidden="true" />
                      <div>
                        <strong>{s.foundTitle}</strong>
                        <ul>
                          {findings.map((key) => (
                            <li key={key}>{s.findings[key]}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <p className="qr-scan qr-scan--ok">
                      <TbShieldCheck aria-hidden="true" /> {s.nothingFound}
                    </p>
                  )}

                  {lat != null && lon != null && (
                    <div className="meta-section meta-location">
                      <h3>
                        <TbMapPin aria-hidden="true" /> {s.sections.location}
                      </h3>
                      <p className="meta-coords">
                        {lat.toFixed(6)}, {lon.toFixed(6)}
                        {tags.GPSAltitude != null && ` · ${Math.round(tags.GPSAltitude)} m`}
                      </p>
                      <p>
                        <a
                          className="link-normal"
                          href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          OpenStreetMap
                        </a>{' '}
                        ·{' '}
                        <a
                          className="link-normal"
                          href={`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Google Maps
                        </a>
                      </p>
                    </div>
                  )}
                  {['camera', 'capture', 'dates', 'author', 'image'].map(section)}
                  {otherKeys.length > 0 && (
                    <details className="meta-section meta-all">
                      <summary>{s.allTags.replace('{n}', otherKeys.length)}</summary>
                      <dl>
                        {otherKeys.map((tag) => (
                          <div key={tag} className="meta-row">
                            <dt>{tag}</dt>
                            <dd>{formatValue(tag, tags[tag], locale)}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="bgr-panel">
            <fieldset className="panel-group">
              <legend>{s.removeHeading}</legend>
              <p className="field-hint">{s.removeHint}</p>
              <div className="tool-actions">
                <button type="button" className="contact-btn" disabled={!selected || busy} onClick={() => downloadClean(selected)}>
                  <TbDownload aria-hidden="true" /> {s.downloadClean}
                </button>
                {items.length > 1 && (
                  <button type="button" className="social-btn" disabled={busy} onClick={downloadAll}>
                    <TbFileZip aria-hidden="true" /> {s.downloadAll.replace('{n}', items.length)}
                  </button>
                )}
              </div>
              <p className="field-hint">{s.losslessNote}</p>
            </fieldset>
          </div>
        </div>
      )}

      <ToolFooter tool={TOOL} credits="exifr" how={s.how} faq={s.faq} />
    </section>
  );
}
