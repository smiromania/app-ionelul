import { useMemo, useState } from 'react';
import { TbArrowsExchange, TbDownload } from 'react-icons/tb';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { saveBlob, saveText } from '../../tools/files';
import { base64ToBytes, bytesToBase64, decodeBase64Text, decodeUrl, encodeBase64Text, encodeUrl, formatBase64 } from '../../tools/text/encode';

const TOOL = tools.find((tool) => tool.id === 'base64-encoder');
const MAX_FILE = 20 * 1024 * 1024;

/** Converts `input`; returns { output } or { error } with a key into the copy's `errors`. */
function convert(mode, direction, input, o) {
  if (!input) return { output: '' };
  try {
    if (mode === 'url') return { output: direction === 'encode' ? encodeUrl(input, o.full) : decodeUrl(input, o.full) };
    return { output: direction === 'encode' ? encodeBase64Text(input, o) : decodeBase64Text(input) };
  } catch (error) {
    return { error: error.message === 'binary' ? 'binary' : mode };
  }
}

export default function Base64Encoder() {
  const { locale, t } = useI18n();
  const s = t.base64;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('base64');
  const [direction, setDirection] = useState('encode');
  const [input, setInput] = useState('');
  const [options, setOptions] = useState({ urlSafe: false, wrap: false, full: false, dataUri: false });
  const [fileError, setFileError] = useState(null);
  const [fileOutput, setFileOutput] = useState(null);

  const result = useMemo(() => convert(mode, direction, input, options), [mode, direction, input, options]);
  const output = fileOutput ?? result.output ?? '';
  const setOption = (key) => (event) => setOptions((o) => ({ ...o, [key]: event.target.checked }));

  async function openFile(file) {
    if (!file) return;
    setFileError(null);
    if (file.size > MAX_FILE) {
      setFileError(s.fileTooLarge);
      return;
    }
    const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
    const body = formatBase64(base64, options);
    setFileOutput(options.dataUri ? `data:${file.type || 'application/octet-stream'};base64,${body}` : body);
    setInput('');
    setMode('base64');
    setDirection('encode');
  }

  function downloadDecoded() {
    try {
      saveBlob(new Blob([base64ToBytes(input.replace(/^data:[^,]*,/, ''))]), 'decoded.bin');
    } catch {
      setFileError(s.errors.base64);
    }
  }

  const change = (setter) => (value) => {
    setter(value);
    setFileOutput(null);
    setFileError(null);
  };
  const error = fileError ?? (result.error ? s.errors[result.error] : null);

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <TextEditor
            id="b64-input"
            label={s.input}
            value={input}
            onChange={change(setInput)}
            rows={9}
            placeholder={direction === 'encode' ? s.placeholderEncode : s.placeholderDecode}
          />
          <div className="tool-actions">
            <button
              type="button"
              className="social-btn"
              disabled={!output}
              onClick={() => {
                setInput(output);
                setDirection(direction === 'encode' ? 'decode' : 'encode');
                setFileOutput(null);
              }}
            >
              <TbArrowsExchange aria-hidden="true" /> {s.swap}
            </button>
          </div>
          <TextEditor id="b64-output" label={s.output} value={output} onChange={() => {}} rows={9} readOnly>
            {error && (
              <small className="field-hint" role="alert">
                {error}
              </small>
            )}
            {output && <small className="field-hint">{s.size.replace('{in}', [...input].length).replace('{out}', output.length)}</small>}
          </TextEditor>
          <div className="tool-actions">
            <button type="button" className="social-btn" disabled={!output} onClick={() => saveText(output, 'output.txt')}>
              <TbDownload aria-hidden="true" /> {s.downloadText}
            </button>
            {mode === 'base64' && direction === 'decode' && (
              <button type="button" className="social-btn" disabled={!input} onClick={downloadDecoded}>
                <TbDownload aria-hidden="true" /> {s.downloadFile}
              </button>
            )}
          </div>
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <div className="segmented scan-modes" role="tablist" aria-label={s.modeLabel} style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {['base64', 'url'].map((id) => (
                <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} onClick={() => change(setMode)(id)}>
                  {s.modes[id]}
                </button>
              ))}
            </div>
            <div className="segmented scan-modes" role="tablist" aria-label={s.directionLabel} style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              {['encode', 'decode'].map((id) => (
                <button key={id} type="button" role="tab" aria-selected={direction === id} className={direction === id ? 'active' : ''} onClick={() => change(setDirection)(id)}>
                  {s.directions[id]}
                </button>
              ))}
            </div>
          </div>

          <fieldset className="panel-group">
            <legend>{s.options}</legend>
            {mode === 'base64' && direction === 'encode' && (
              <>
                <label className="check-field">
                  <input type="checkbox" checked={options.urlSafe} onChange={setOption('urlSafe')} />
                  {s.urlSafe}
                </label>
                <label className="check-field">
                  <input type="checkbox" checked={options.wrap} onChange={setOption('wrap')} />
                  {s.wrap}
                </label>
                <label className="check-field">
                  <input type="checkbox" checked={options.dataUri} onChange={setOption('dataUri')} />
                  {s.dataUri}
                </label>
                <label className="text-btn">
                  {s.fromFile}
                  <input type="file" className="visually-hidden" onChange={(event) => { openFile(event.target.files[0]); event.target.value = ''; }} />
                </label>
                <small className="field-hint">{s.fileHint}</small>
              </>
            )}
            {mode === 'base64' && direction === 'decode' && <small className="field-hint">{s.decodeHint}</small>}
            {mode === 'url' && (
              <label className="check-field">
                <input type="checkbox" checked={options.full} onChange={setOption('full')} />
                {s.fullUrl}
              </label>
            )}
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
