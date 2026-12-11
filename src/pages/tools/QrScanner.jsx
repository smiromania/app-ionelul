import { useEffect, useRef, useState } from 'react';
import {
  TbAlertTriangle,
  TbBolt,
  TbBoltOff,
  TbCalendarPlus,
  TbCamera,
  TbCameraOff,
  TbClipboardCopy,
  TbExternalLink,
  TbEye,
  TbEyeOff,
  TbFileSpreadsheet,
  TbMail,
  TbMapPin,
  TbMessage,
  TbPhone,
  TbPhoto,
  TbPhotoPlus,
  TbSearch,
  TbTrash,
  TbUserPlus,
} from 'react-icons/tb';
import FileDrop from '../../components/tool/FileDrop';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { CONVERTED_ACCEPT, toBrowserImage } from '../../components/tool/browserImage';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { formatLabel, historyCsv, parseContent } from '../../tools/scan/parse';
import { yieldToMain } from '../../tools/yieldToMain';

/** The decoder (zxing-cpp, ~1 MB of WebAssembly) loads on first use. */
const reader = () => import('../../tools/scan/read');

const TOOL = tools.find((tool) => tool.id === 'qr-scanner');
const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif', 'image/bmp', ...CONVERTED_ACCEPT].join(',');

/** Camera frames are decoded at most this wide; enough for codes, quick to scan. */
const FRAME_MAX = 1280;
/** Still images are decoded at most this large. */
const IMAGE_MAX = 4000;
/** Ms between camera decodes. */
const SCAN_INTERVAL = 120;
/** The same code seen again within this many ms isn't added twice. */
const REPEAT_MS = 4000;

let nextId = 1;

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function beep() {
  try {
    const audio = new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 1760;
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.12);
    osc.onended = () => audio.close();
  } catch {
    // No audio: scanning still works.
  }
}

function imageDataOf(source, width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), scale };
}

function Overlay({ width, height, codes, selectedKey }) {
  return (
    <svg className="scan-overlay" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {codes.map((code, i) => {
        const points = code.points.map((p) => `${p.x},${p.y}`).join(' ');
        const active = selectedKey != null && code.key === selectedKey;
        const label = code.points[0];
        const size = Math.max(14, Math.min(width, height) / 28);
        return (
          <g key={i} className={active ? 'active' : ''}>
            <polygon points={points} style={{ strokeWidth: size / 5 }} />
            {codes.length > 1 && (
              <text x={label.x} y={label.y - size / 3} style={{ fontSize: size }}>
                {i + 1}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export default function QrScanner() {
  const { locale, t } = useI18n();
  const s = t.codeScanner;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('camera');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState('');
  const [torch, setTorch] = useState({ available: false, on: false });
  const [live, setLive] = useState({ width: 0, height: 0, codes: [] });
  const [options, setOptions] = useState({ beep: true, vibrate: true, continuous: true });
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [image, setImage] = useState(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState(null);

  const videoRef = useRef(null);
  const trackRef = useRef(null);
  const recentRef = useRef(new Map());
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  function addResults(codes, source) {
    const now = Date.now();
    const fresh = [];
    for (const code of codes) {
      const key = `${code.format}\u0000${code.text}`;
      if (source === 'camera' && now - (recentRef.current.get(key) ?? 0) < REPEAT_MS) {
        recentRef.current.set(key, now);
        continue;
      }
      recentRef.current.set(key, now);
      fresh.push({
        id: nextId++,
        key,
        format: code.format,
        formatLabel: formatLabel(code.format),
        text: code.text,
        content: parseContent(code.text, code.format),
        time: new Date(),
        source,
      });
    }
    if (!fresh.length) return fresh;
    setHistory((current) => [...fresh.toReversed(), ...current].slice(0, 200));
    setSelectedId(fresh[0].id);
    setShowPassword(false);
    return fresh;
  }
  const addResultsRef = useRef(addResults);
  useEffect(() => {
    addResultsRef.current = addResults;
  });

  // Camera: open the stream, then decode frames until stopped.
  useEffect(() => {
    if (!cameraOn) return undefined;
    let stopped = false;
    let timer = 0;
    let stream = null;
    const video = videoRef.current;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' });
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (stopped) return;
      video.srcObject = stream;
      await video.play();
      const [track] = stream.getVideoTracks();
      trackRef.current = track;
      setTorch({ available: Boolean(track.getCapabilities?.().torch), on: false });
      const all = await navigator.mediaDevices.enumerateDevices();
      if (!stopped) setDevices(all.filter((d) => d.kind === 'videoinput'));
      loop();
    }

    async function loop() {
      if (stopped) return;
      if (video && video.readyState >= 2 && video.videoWidth) {
        const { data, scale } = imageDataOf(video, video.videoWidth, video.videoHeight, FRAME_MAX);
        try {
          const codes = await (await reader()).readFrame(data);
          if (stopped) return;
          const scaled = codes.map((code) => ({
            ...code,
            key: `${code.format}\u0000${code.text}`,
            points: code.points.map((p) => ({ x: p.x / scale, y: p.y / scale })),
          }));
          setLive({ width: video.videoWidth, height: video.videoHeight, codes: scaled });
          if (codes.length) {
            const fresh = addResultsRef.current(codes, 'camera');
            if (fresh.length) {
              if (optionsRef.current.beep) beep();
              if (optionsRef.current.vibrate) navigator.vibrate?.(80);
              if (!optionsRef.current.continuous) {
                setCameraOn(false);
                return;
              }
            }
          }
        } catch (error) {
          console.error(error);
        }
      }
      timer = setTimeout(loop, SCAN_INTERVAL);
    }

    start().catch((error) => {
      if (stopped) return;
      console.error(error);
      setCameraError(
        error.name === 'NotAllowedError' || error.name === 'SecurityError'
          ? 'denied'
          : error.name === 'NotFoundError' || error.name === 'OverconstrainedError'
            ? 'notFound'
            : error.name === 'NotSupportedError'
              ? 'unsupported'
              : 'failed',
      );
      setCameraOn(false);
    });

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      trackRef.current = null;
      if (video) video.srcObject = null;
    };
  }, [cameraOn, deviceId]);

  function startCamera() {
    setCameraError(null);
    setLive({ width: 0, height: 0, codes: [] });
    setCameraOn(true);
  }

  async function toggleTorch() {
    const track = trackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch.on }] });
      setTorch((current) => ({ ...current, on: !current.on }));
    } catch {
      setTorch({ available: false, on: false });
    }
  }

  async function scanFiles(files) {
    setImageError(null);
    setImageBusy(true);
    let last = null;
    let found = 0;
    for (const original of files) {
      await yieldToMain();
      try {
        const file = await toBrowserImage(original);
        const bitmap = await createImageBitmap(file);
        const { data, scale } = imageDataOf(bitmap, bitmap.width, bitmap.height, IMAGE_MAX);
        bitmap.close();
        const codes = await (await reader()).readImage(data);
        const keyed = codes.map((code) => ({
          ...code,
          key: `${code.format}\u0000${code.text}`,
          points: code.points.map((p) => ({ x: p.x / scale, y: p.y / scale })),
        }));
        found += codes.length;
        addResults(codes, file.name);
        if (last) URL.revokeObjectURL(last.url);
        last = { url: URL.createObjectURL(file), name: file.name, width: data.width / scale, height: data.height / scale, codes: keyed };
      } catch (error) {
        console.error(error);
        setImageError(s.image.unreadable.replace('{name}', original.name));
      }
    }
    if (last) {
      setImage((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return last;
      });
    }
    if (last && !found) setImageError(s.image.none);
    setImageBusy(false);
  }

  async function copy(text, message = s.copied) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(message);
    } catch {
      setNotice(s.copyFailed);
    }
    setTimeout(() => setNotice(null), 2500);
  }

  const selected = history.find((item) => item.id === selectedId) ?? history[0] ?? null;
  const dateFmt = (date) =>
    date?.toLocaleString(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' }) ?? '';

  function details(item) {
    const c = item.content;
    const rows = [];
    const actions = [];
    const link = (href, Icon, label, external = false) => (
      <a key={label} className="social-btn" href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        <Icon aria-hidden="true" /> {label}
      </a>
    );
    const button = (onClick, Icon, label) => (
      <button key={label} type="button" className="social-btn" onClick={onClick}>
        <Icon aria-hidden="true" /> {label}
      </button>
    );

    switch (c.type) {
      case 'url':
        rows.push([s.fields.site, <strong key="h">{c.host}</strong>]);
        actions.push(link(c.href, TbExternalLink, s.actions.open, true));
        break;
      case 'wifi':
        rows.push([s.fields.network, c.ssid], [s.fields.security, c.security === 'nopass' ? s.fields.open : c.security]);
        if (c.password) {
          rows.push([
            s.fields.password,
            <span key="p" className="scan-password">
              <code>{showPassword ? c.password : '•'.repeat(Math.min(12, c.password.length))}</code>
              <button type="button" className="icon-btn" onClick={() => setShowPassword((v) => !v)} title={showPassword ? s.actions.hide : s.actions.show}>
                {showPassword ? <TbEyeOff aria-hidden="true" /> : <TbEye aria-hidden="true" />}
                <span className="visually-hidden">{showPassword ? s.actions.hide : s.actions.show}</span>
              </button>
            </span>,
          ]);
          actions.push(button(() => copy(c.password, s.passwordCopied), TbClipboardCopy, s.actions.copyPassword));
        }
        if (c.hidden) rows.push([s.fields.hidden, s.yes]);
        break;
      case 'email':
        rows.push([s.fields.to, c.to]);
        if (c.subject) rows.push([s.fields.subject, c.subject]);
        if (c.body) rows.push([s.fields.message, c.body]);
        actions.push(link(c.href, TbMail, s.actions.email));
        break;
      case 'phone':
        rows.push([s.fields.phone, c.phone]);
        actions.push(link(c.href, TbPhone, s.actions.call));
        break;
      case 'sms':
        rows.push([s.fields.phone, c.phone]);
        if (c.message) rows.push([s.fields.message, c.message]);
        actions.push(link(c.href, TbMessage, s.actions.sms));
        break;
      case 'location':
        rows.push([s.fields.coordinates, `${c.lat}, ${c.lng}`]);
        actions.push(
          link(`https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=16/${c.lat}/${c.lng}`, TbMapPin, 'OpenStreetMap', true),
          link(`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`, TbMapPin, 'Google Maps', true),
        );
        break;
      case 'contact':
        if (c.name) rows.push([s.fields.name, c.name]);
        if (c.org || c.title) rows.push([s.fields.company, [c.title, c.org].filter(Boolean).join(', ')]);
        c.phones.forEach((phone) => rows.push([s.fields.phone, phone]));
        c.emails.forEach((email) => rows.push([s.fields.email, email]));
        if (c.url) rows.push([s.fields.website, c.url]);
        if (c.address) rows.push([s.fields.address, c.address]);
        actions.push(
          button(
            () => saveBlob(new Blob([c.vcard], { type: 'text/vcard' }), `${(c.name || 'contact').replace(/[^\p{L}\d]+/gu, '-')}.vcf`),
            TbUserPlus,
            s.actions.saveContact,
          ),
        );
        break;
      case 'event':
        if (c.title) rows.push([s.fields.event, c.title]);
        if (c.start) rows.push([s.fields.start, dateFmt(c.start)]);
        if (c.end) rows.push([s.fields.end, dateFmt(c.end)]);
        if (c.location) rows.push([s.fields.place, c.location]);
        if (c.description) rows.push([s.fields.description, c.description]);
        actions.push(button(() => saveBlob(new Blob([c.ics], { type: 'text/calendar' }), 'event.ics'), TbCalendarPlus, s.actions.addEvent));
        break;
      case 'payment':
        rows.push([s.fields.beneficiary, c.name], [s.fields.iban, <code key="i">{c.iban}</code>]);
        if (c.bic) rows.push([s.fields.bic, c.bic]);
        if (c.amount != null) rows.push([s.fields.amount, `${c.amount.toLocaleString(intlLocale(locale), { minimumFractionDigits: 2 })} ${c.currency}`]);
        if (c.reference || c.remittance) rows.push([s.fields.reference, c.reference || c.remittance]);
        actions.push(button(() => copy(c.iban.replace(/\s/g, ''), s.ibanCopied), TbClipboardCopy, s.actions.copyIban));
        break;
      case 'product':
        rows.push([c.isbn ? 'ISBN' : s.fields.productCode, <code key="c">{c.code}</code>]);
        if (c.isbn) actions.push(link(`https://openlibrary.org/isbn/${c.code}`, TbSearch, 'Open Library', true));
        else actions.push(link(`https://world.openfoodfacts.org/product/${c.code}`, TbSearch, 'Open Food Facts', true));
        actions.push(link(`https://www.google.com/search?q=${encodeURIComponent(c.code)}`, TbSearch, s.actions.search, true));
        break;
      case 'gs1':
        c.items.forEach((entry) => rows.push([`${s.gs1[entry.key] ?? 'AI'} (${entry.ai})`, entry.value]));
        break;
      default:
        break;
    }
    return { rows, actions };
  }

  const view = selected && details(selected);
  const warnings = selected?.content.type === 'url'
    ? ['insecure', 'ip', 'punycode', 'shortener'].filter((key) => selected.content[key])
    : [];

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace pdf-workspace scan-workspace">
        <div className="pdf-main">
          <div className="segmented scan-modes" role="tablist" aria-label={s.modeLabel}>
            {[
              ['camera', TbCamera, s.modes.camera],
              ['image', TbPhoto, s.modes.image],
            ].map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                className={mode === id ? 'active' : ''}
                onClick={() => {
                  setMode(id);
                  if (id !== 'camera') setCameraOn(false);
                }}
              >
                <Icon aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          {mode === 'camera' ? (
            <div className="scan-camera">
              <div className={`scan-viewport${cameraOn ? ' scan-viewport--on' : ''}`}>
                <video ref={videoRef} muted playsInline aria-label={s.camera.video} />
                {cameraOn && live.width > 0 && <Overlay width={live.width} height={live.height} codes={live.codes} />}
                {cameraOn && <div className="scan-reticle" aria-hidden="true" />}
                {!cameraOn && (
                  <div className="scan-placeholder">
                    <TbCamera aria-hidden="true" />
                    <p>{s.camera.intro}</p>
                    <button type="button" className="contact-btn" onClick={startCamera}>
                      <TbCamera aria-hidden="true" /> {s.camera.start}
                    </button>
                  </div>
                )}
              </div>
              {cameraError && (
                <p className="form-status form-status--error" role="alert">
                  {s.camera.errors[cameraError]}
                </p>
              )}
              {cameraOn && (
                <div className="tool-actions scan-camera__controls">
                  <button type="button" className="social-btn" onClick={() => setCameraOn(false)}>
                    <TbCameraOff aria-hidden="true" /> {s.camera.stop}
                  </button>
                  {torch.available && (
                    <button type="button" className="social-btn" aria-pressed={torch.on} onClick={toggleTorch}>
                      {torch.on ? <TbBoltOff aria-hidden="true" /> : <TbBolt aria-hidden="true" />} {torch.on ? s.camera.torchOff : s.camera.torchOn}
                    </button>
                  )}
                  {devices.length > 1 && (
                    <div className="field field--inline">
                      <label htmlFor="scan-device">{s.camera.device}</label>
                      <select id="scan-device" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                        <option value="">{s.camera.auto}</option>
                        {devices.map((device, i) => (
                          <option key={device.deviceId || i} value={device.deviceId}>
                            {device.label || `${s.camera.device} ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
              <p className="field-hint">{s.camera.hint}</p>
            </div>
          ) : (
            <div className="scan-images">
              <FileDrop
                onFiles={scanFiles}
                accept={ACCEPT}
                multiple
                icon={TbPhotoPlus}
                title={t.tool.drop.titleMultiple}
                hint={t.tool.drop.hint}
                formats={s.image.formats}
                cameraLabel={t.tool.drop.camera}
                busyLabel={imageBusy ? s.image.reading : undefined}
                error={imageError ?? undefined}
              />
              {image && (
                <div className="scan-still">
                  <img src={image.url} alt={image.name} />
                  <Overlay width={image.width} height={image.height} codes={image.codes} selectedKey={selected?.key} />
                </div>
              )}
            </div>
          )}

          <fieldset className="panel-group scan-options">
            <legend>{s.options.heading}</legend>
            {['continuous', 'beep', 'vibrate'].map((key) => (
              <label key={key} className="check-field">
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={(e) => setOptions((current) => ({ ...current, [key]: e.target.checked }))}
                />
                {s.options[key]}
              </label>
            ))}
          </fieldset>
        </div>

        <aside className="bgr-panel scan-results" aria-label={s.results.heading}>
          <div className="panel-group">
            <h2 className="panel-group__title">{s.results.heading}</h2>
            {!selected ? (
              <p className="field-hint">{s.results.empty}</p>
            ) : (
              <div className="scan-result" aria-live="polite">
                <p className="scan-result__meta">
                  <span className="scan-chip">{selected.formatLabel}</span>
                  <span className="scan-chip scan-chip--type">{s.types[selected.content.type]}</span>
                </p>
                {warnings.length > 0 && (
                  <ul className="qr-warnings">
                    {warnings.map((key) => (
                      <li key={key}>
                        <TbAlertTriangle aria-hidden="true" /> {s.warnings[key]}
                      </li>
                    ))}
                  </ul>
                )}
                {view.rows.length > 0 && (
                  <dl className="scan-fields">
                    {view.rows.map(([label, value], i) => (
                      <div key={i} className="meta-row">
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <pre className="scan-raw">{selected.text}</pre>
                <div className="tool-actions scan-actions">
                  {view.actions}
                  <button type="button" className="social-btn" onClick={() => copy(selected.text)}>
                    <TbClipboardCopy aria-hidden="true" /> {s.actions.copy}
                  </button>
                </div>
                {selected.content.type === 'wifi' && <p className="field-hint">{s.wifiHint}</p>}
              </div>
            )}
            {notice && (
              <p className="field-hint" role="status">
                {notice}
              </p>
            )}
          </div>

          {history.length > 0 && (
            <div className="panel-group">
              <h2 className="panel-group__title">{s.history.heading.replace('{n}', history.length)}</h2>
              <ol className="scan-history">
                {history.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={item.id === selected?.id ? 'active' : ''}
                      aria-pressed={item.id === selected?.id}
                      onClick={() => {
                        setSelectedId(item.id);
                        setShowPassword(false);
                      }}
                    >
                      <span className="scan-history__text">{item.text}</span>
                      <span className="scan-history__meta">
                        {item.formatLabel} · {item.time.toLocaleTimeString(intlLocale(locale))}
                        {item.source !== 'camera' && ` · ${item.source}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className="tool-actions">
                <button type="button" className="social-btn" onClick={() => copy(history.map((item) => item.text).join('\n'), s.allCopied)}>
                  <TbClipboardCopy aria-hidden="true" /> {s.history.copyAll}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  onClick={() =>
                    saveBlob(
                      new Blob([historyCsv(history.toReversed(), s.history.csvHeaders)], { type: 'text/csv;charset=utf-8' }),
                      'scans.csv',
                    )
                  }
                >
                  <TbFileSpreadsheet aria-hidden="true" /> {s.history.csv}
                </button>
                <button
                  type="button"
                  className="social-btn"
                  onClick={() => {
                    setHistory([]);
                    setSelectedId(null);
                    recentRef.current.clear();
                  }}
                >
                  <TbTrash aria-hidden="true" /> {s.history.clear}
                </button>
              </div>
            </div>
          )}
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="zxing" how={s.how} faq={s.faq} />
    </section>
  );
}
