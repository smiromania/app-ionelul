import { useCallback, useEffect, useRef, useState } from 'react';
import { TbCamera, TbCameraOff, TbDownload, TbMaximize, TbPlayerPause, TbPlayerPlay, TbPlayerRecordFilled, TbPlayerSkipBack, TbPlayerStopFilled } from 'react-icons/tb';
import HexColorField from '../../components/tool/HexColorField';
import RangeField from '../../components/tool/RangeField';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useJobActivity from '../../hooks/useJobActivity';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob } from '../../tools/files';
import useRecorder, { clockText, extensionFor } from '../../tools/record/useRecorder';

const TOOL = tools.find((tool) => tool.id === 'teleprompter');
const STORE = 'teleprompter-script';
const MIMES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'];
const SHAPES = { landscape: [1920, 1080], portrait: [1080, 1920], square: [1080, 1080] };

export default function Teleprompter() {
  const { locale, t } = useI18n();
  const s = t.teleprompter;
  const r = t.screenRecorder;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [text, setText] = useState('');
  const [look, setLook] = useState({ speed: 130, size: 42, width: 80, guide: 30, dim: 45, color: '#ffffff', mirror: false, countdown: 3 });
  const [shape, setShape] = useState('landscape');
  const [devices, setDevices] = useState({ cameras: [], mics: [] });
  const [chosen, setChosen] = useState({ camera: '', mic: '' });
  const [camera, setCamera] = useState(null); // the live MediaStream
  const [cameraError, setCameraError] = useState(null);
  const [rolling, setRolling] = useState(false);
  useJobActivity(rolling);
  const [count, setCount] = useState(null);
  const stage = useRef(null);
  const videoRef = useRef(null);
  const scroller = useRef(null);
  const at = useRef(0);
  const live = useRef(look);
  const set = (key) => (value) => setLook((current) => ({ ...current, [key]: value }));

  const words = text.split(/\s+/).filter(Boolean).length;

  // The script survives a reload; it never leaves this browser.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = localStorage.getItem(STORE);
        if (saved) setText((current) => current || saved);
      } catch {
        // Storage blocked: the script just isn't kept.
      }
    });
    return () => clearTimeout(timer);
  }, []);
  function write(value) {
    setText(value);
    try {
      localStorage.setItem(STORE, value);
    } catch {
      // As above.
    }
  }

  useEffect(() => {
    live.current = { ...look, words };
  });

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = camera;
    return () => camera?.getTracks().forEach((track) => track.stop());
  }, [camera]);

  async function openCamera(next = {}) {
    const wanted = { shape, ...chosen, ...next };
    const [width, height] = SHAPES[wanted.shape];
    setCameraError(null);
    // Phones give one app the camera at a time: let go of the old one first.
    camera?.getTracks().forEach((track) => track.stop());
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: width }, height: { ideal: height }, aspectRatio: { ideal: width / height }, ...(wanted.camera ? { deviceId: { exact: wanted.camera } } : { facingMode: 'user' }) },
        audio: { echoCancellation: true, noiseSuppression: true, ...(wanted.mic ? { deviceId: { exact: wanted.mic } } : {}) },
      });
      setCamera(stream);
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices({ cameras: list.filter((device) => device.kind === 'videoinput' && device.deviceId), mics: list.filter((device) => device.kind === 'audioinput' && device.deviceId) });
    } catch (openError) {
      console.warn(openError);
      setCamera(null);
      setCameraError(openError.name === 'NotAllowedError' ? s.errors.denied : s.errors.missing);
    }
  }

  const getStream = useCallback(async () => ({ stream: new MediaStream(camera.getTracks().map((track) => track.clone())) }), [camera]);
  const recorder = useRecorder({ getStream, mimes: MIMES, videoBitsPerSecond: 8_000_000 });
  const recording = recorder.state === 'recording' || recorder.state === 'paused';

  // Scrolls so that `speed` words pass each minute, whatever the text size.
  useEffect(() => {
    if (!rolling) return undefined;
    let frame = 0;
    let last = performance.now();
    const step = (now) => {
      const box = scroller.current;
      const script = box.firstElementChild;
      at.current += (((script.offsetHeight / Math.max(1, live.current.words)) * live.current.speed) / 60) * ((now - last) / 1000);
      last = now;
      box.scrollTop = at.current;
      if (at.current >= box.scrollHeight - box.clientHeight) setRolling(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [rolling]);

  // A countdown, then the script rolls.
  useEffect(() => {
    if (count == null) return undefined;
    const timer = setTimeout(() => {
      setCount(count > 1 ? count - 1 : null);
      if (count <= 1) setRolling(true);
    }, 1000);
    return () => clearTimeout(timer);
  }, [count]);

  function toggle() {
    if (count != null) setCount(null);
    else if (rolling) setRolling(false);
    else {
      const box = scroller.current;
      if (at.current >= box.scrollHeight - box.clientHeight - 1) restart();
      if (at.current < 1) begin();
      else setRolling(true);
    }
  }
  function begin() {
    if (look.countdown) setCount(look.countdown);
    else setRolling(true);
  }
  function restart() {
    at.current = 0;
    scroller.current.scrollTop = 0;
  }
  async function record() {
    restart();
    setRolling(false);
    await recorder.start();
    begin();
  }
  function stop() {
    recorder.stop();
    setRolling(false);
    setCount(null);
  }

  function onKeyDown(event) {
    if (event.target.closest('button')) return;
    const actions = {
      ' ': toggle,
      ArrowUp: () => set('speed')(Math.min(300, look.speed + 5)),
      ArrowDown: () => set('speed')(Math.max(40, look.speed - 5)),
      Home: restart,
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  const recorderError = recorder.error && (r.errors[recorder.error] ?? r.errors.recorder);
  const [w, h] = SHAPES[shape];

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          {/* Focusable so the keyboard drives it: space, arrows, Home. */}
          <div ref={stage} className="tp-stage" style={{ aspectRatio: `${w} / ${h}`, maxWidth: `calc(75vh * ${w / h})` }} role="group" aria-label={s.stage} tabIndex={0} onKeyDown={onKeyDown}>
            <video ref={videoRef} muted playsInline autoPlay hidden={!camera} />
            <div className="tp-dim" style={{ opacity: camera ? look.dim / 100 : 1 }} />
            <div
              ref={scroller}
              className="tp-scroll"
              data-testid="prompter"
              onScroll={(event) => {
                // The reader scrolled by hand: go on from there.
                if (Math.abs(event.currentTarget.scrollTop - at.current) > 3) at.current = event.currentTarget.scrollTop;
              }}
            >
              <div className="tp-text" style={{ fontSize: look.size, color: look.color, width: `${look.width}%`, paddingTop: `${look.guide}cqh`, paddingBottom: `${100 - look.guide}cqh`, transform: look.mirror ? 'scaleX(-1)' : undefined }}>
                {text || s.placeholder}
              </div>
            </div>
            <div className="tp-guide" style={{ top: `${look.guide}%` }} aria-hidden="true" />
            {count > 0 && (
              <div className="tp-count" role="status">
                {count}
              </div>
            )}
            {recording && (
              <span className="tp-rec">
                <TbPlayerRecordFilled aria-hidden="true" /> {clockText(recorder.seconds)}
              </span>
            )}
          </div>

          <div className="tool-actions">
            <button type="button" className="contact-btn" onClick={toggle} disabled={!words}>
              {rolling || count != null ? <TbPlayerPause aria-hidden="true" /> : <TbPlayerPlay aria-hidden="true" />} {rolling || count != null ? s.pause : s.roll}
            </button>
            <button type="button" className="social-btn" onClick={restart}>
              <TbPlayerSkipBack aria-hidden="true" /> {s.restart}
            </button>
            <button type="button" className="social-btn" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current.requestFullscreen?.().catch(() => {}))}>
              <TbMaximize aria-hidden="true" /> {s.fullscreen}
            </button>
            {!recording && (
              <button type="button" className="social-btn" onClick={() => (camera ? setCamera(null) : openCamera())}>
                {camera ? <TbCameraOff aria-hidden="true" /> : <TbCamera aria-hidden="true" />} {camera ? s.cameraOff : s.cameraOn}
              </button>
            )}
            {camera && !recording && (
              <button type="button" className="contact-btn" onClick={record} disabled={!words}>
                <TbPlayerRecordFilled aria-hidden="true" /> {recorder.result ? r.again : r.start}
              </button>
            )}
            {recording && (
              <>
                <button type="button" className="social-btn" onClick={recorder.state === 'paused' ? recorder.resume : recorder.pause}>
                  {recorder.state === 'paused' ? r.resume : s.pauseRecording}
                </button>
                <button type="button" className="contact-btn" onClick={stop}>
                  <TbPlayerStopFilled aria-hidden="true" /> {r.stop}
                </button>
              </>
            )}
          </div>
          <p className="field-hint">{s.keys}</p>
          {(cameraError || recorderError) && (
            <p className="form-status form-status--error" role="alert">
              {cameraError ?? recorderError}
            </p>
          )}

          {recorder.result && (
            <div className="panel-group">
              <h2 className="panel-group__title">{s.recording}</h2>
              <video src={recorder.result.url} controls playsInline className="sub-result" />
              <div className="tool-actions">
                <button type="button" className="contact-btn" onClick={() => saveBlob(recorder.result.blob, `teleprompter.${extensionFor(recorder.result.mime)}`)}>
                  <TbDownload aria-hidden="true" /> {r.download.replace('{format}', extensionFor(recorder.result.mime).toUpperCase())}
                </button>
                <button type="button" className="social-btn" onClick={recorder.reset}>
                  {r.discard}
                </button>
              </div>
            </div>
          )}

          <TextEditor id="tp-text" label={s.script} value={text} onChange={write} rows={10} placeholder={s.placeholder} />
          <p className="field-hint">{s.length.replace('{words}', words).replace('{time}', clockText(Math.round((words / look.speed) * 60)))}</p>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.text}</legend>
            <RangeField label={s.speed} value={look.speed} min={40} max={300} step={5} onChange={set('speed')} />
            <RangeField label={s.size} value={look.size} min={16} max={120} unit=" px" onChange={set('size')} />
            <RangeField label={s.width} value={look.width} min={30} max={100} unit="%" onChange={set('width')} />
            <RangeField label={s.guide} hint={s.guideHint} value={look.guide} min={10} max={70} unit="%" onChange={set('guide')} />
            <RangeField label={s.dim} value={look.dim} min={0} max={90} unit="%" onChange={set('dim')} />
            <RangeField label={s.countdown} value={look.countdown} min={0} max={10} unit=" s" onChange={set('countdown')} />
            <HexColorField id="tp-color" label={t.textOnImage.color} value={look.color} onChange={set('color')} />
            <label className="check-field">
              <input type="checkbox" checked={look.mirror} onChange={(e) => set('mirror')(e.target.checked)} />
              {s.mirror}
            </label>
          </fieldset>
          <fieldset className="panel-group" disabled={recording}>
            <legend>{s.camera}</legend>
            <div className="field">
              <label htmlFor="tp-shape">{s.shape}</label>
              <select
                id="tp-shape"
                value={shape}
                onChange={(e) => {
                  setShape(e.target.value);
                  if (camera) openCamera({ shape: e.target.value });
                }}
              >
                {Object.keys(SHAPES).map((key) => (
                  <option key={key} value={key}>
                    {s.shapes[key]}
                  </option>
                ))}
              </select>
            </div>
            {camera &&
              [
                ['camera', devices.cameras, s.camera],
                ['mic', devices.mics, s.mic],
              ].map(([key, list, label]) => (
                <div key={key} className="field">
                  <label htmlFor={`tp-${key}`}>{label}</label>
                  <select
                    id={`tp-${key}`}
                    value={chosen[key]}
                    onChange={(e) => {
                      setChosen({ ...chosen, [key]: e.target.value });
                      openCamera({ [key]: e.target.value });
                    }}
                  >
                    <option value="">{s.automatic}</option>
                    {list.map((device, i) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {device.label || `${label} ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            <p className="field-hint">{s.cleanHint}</p>
            <p className="field-hint">{r.privacy}</p>
          </fieldset>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
