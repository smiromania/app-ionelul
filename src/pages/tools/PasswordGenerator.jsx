import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { TbClipboardCopy, TbEye, TbEyeOff, TbRefresh } from 'react-icons/tb';
import RangeField from '../../components/tool/RangeField';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText } from '../../tools/files';
import { crackSeconds, passphrase, passphraseBits, password, passwordBits, pin, pinBits, strength } from '../../tools/password';

const TOOL = tools.find((tool) => tool.id === 'password-generator');
const COUNTS = [1, 5, 10, 20];
const SEPARATORS = ['-', ' ', '.', '_', ''];
/** Rendered on the client only: passwords must never be baked into the prerendered HTML. */
const subscribe = () => () => {};

function crackTime(seconds, c) {
  const units = [
    ['years', 31557600],
    ['days', 86400],
    ['hours', 3600],
    ['minutes', 60],
    ['seconds', 1],
  ];
  if (seconds < 1) return c.instant;
  const years = seconds / 31557600;
  if (years >= 1e9) return c.forever;
  if (years >= 1000) return c.centuries;
  for (const [unit, size] of units) {
    if (seconds >= size) return c[unit].replace('{n}', Math.round(seconds / size));
  }
  return c.instant;
}

export default function PasswordGenerator() {
  const { locale, t } = useI18n();
  const s = t.password;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  const [mode, setMode] = useState('password');
  const [pw, setPw] = useState({ length: 20, upper: true, lower: true, digits: true, symbols: true, noAmbiguous: false, exclude: '' });
  const [pp, setPp] = useState({ words: 5, separator: '-', capitalize: true, number: true });
  const [pinLength, setPinLength] = useState(6);
  const [count, setCount] = useState(1);
  const [nonce, setNonce] = useState(0);
  const [words, setWords] = useState(null);
  const [visible, setVisible] = useState(true);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (mode !== 'passphrase' || words) return;
    fetch('/data/eff-large-wordlist.txt')
      .then((r) => r.text())
      .then((text) => setWords(text.split(/\r?\n/).filter(Boolean)))
      .catch(() => setWords([]));
  }, [mode, words]);

  const results = useMemo(() => {
    void nonce;
    if (!isClient) return [];
    const make =
      mode === 'password' ? () => password(pw) : mode === 'pin' ? () => pin(pinLength) : words?.length ? () => passphrase(words, pp) : null;
    return make ? Array.from({ length: count }, make) : [];
  }, [isClient, mode, pw, pp, pinLength, count, words, nonce]);

  const bits = mode === 'password' ? passwordBits(pw) : mode === 'pin' ? pinBits(pinLength) : passphraseBits(words ?? [], pp);
  const level = strength(bits);
  const setPwKey = (key) => (value) => setPw((o) => ({ ...o, [key]: value }));
  const setPpKey = (key) => (value) => setPp((o) => ({ ...o, [key]: value }));

  async function copy(value, message) {
    setNotice((await copyText(value)) ? message : t.textCommon.copyFailed);
    setTimeout(() => setNotice(null), 2500);
  }

  return (
    <section className="tab-section tab-section--wide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented scan-modes" role="tablist" aria-label={s.modeLabel} style={{ gridTemplateColumns: 'repeat(3, 1fr)', maxWidth: 480 }}>
            {['password', 'passphrase', 'pin'].map((id) => (
              <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>
                {s.modes[id]}
              </button>
            ))}
          </div>

          <div className="panel-group pw-output">
            <ul className="pw-list" aria-live="polite">
              {results.map((value, i) => (
                <li key={`${nonce}-${i}`}>
                  <code className={visible ? '' : 'pw-hidden'}>{visible ? value : '•'.repeat(Math.min(value.length, 32))}</code>
                  <button type="button" className="icon-btn" title={s.copy} onClick={() => copy(value, s.copied)}>
                    <TbClipboardCopy aria-hidden="true" />
                    <span className="visually-hidden">{s.copy}</span>
                  </button>
                </li>
              ))}
              {!results.length && <li className="field-hint">{mode === 'passphrase' && !words ? s.loadingWords : s.none}</li>}
            </ul>
            <div className={`pw-strength pw-strength--${level}`}>
              <div className="wc-bar" role="presentation">
                <span style={{ width: `${Math.min(100, (bits / 128) * 100)}%` }} />
              </div>
              <p>
                <strong>{s.strength[level]}</strong> · {s.bits.replace('{n}', Math.round(bits))} · {s.crack.label}{' '}
                {crackTime(crackSeconds(bits), s.crack)}
              </p>
            </div>
            <div className="tool-actions">
              <button type="button" className="contact-btn" onClick={() => setNonce((n) => n + 1)}>
                <TbRefresh aria-hidden="true" /> {s.generate}
              </button>
              {results.length > 1 && (
                <button type="button" className="social-btn" onClick={() => copy(results.join('\n'), s.copiedAll)}>
                  <TbClipboardCopy aria-hidden="true" /> {s.copyAll}
                </button>
              )}
              <button type="button" className="social-btn" aria-pressed={!visible} onClick={() => setVisible((v) => !v)}>
                {visible ? <TbEyeOff aria-hidden="true" /> : <TbEye aria-hidden="true" />} {visible ? s.hide : s.show}
              </button>
            </div>
            {notice && (
              <p className="field-hint" role="status">
                {notice}
              </p>
            )}
          </div>
        </div>

        <aside className="bgr-panel">
          <fieldset className="panel-group">
            <legend>{s.options}</legend>
            {mode === 'password' && (
              <>
                <RangeField label={s.length} value={pw.length} min={4} max={128} onChange={setPwKey('length')} />
                {['upper', 'lower', 'digits', 'symbols'].map((key) => (
                  <label key={key} className="check-field">
                    <input type="checkbox" checked={pw[key]} onChange={(e) => setPwKey(key)(e.target.checked)} />
                    {s.sets[key]}
                  </label>
                ))}
                <label className="check-field">
                  <input type="checkbox" checked={pw.noAmbiguous} onChange={(e) => setPwKey('noAmbiguous')(e.target.checked)} />
                  {s.noAmbiguous}
                </label>
                <div className="field">
                  <label htmlFor="pw-exclude">{s.exclude}</label>
                  <input id="pw-exclude" value={pw.exclude} onChange={(e) => setPwKey('exclude')(e.target.value)} autoComplete="off" spellCheck={false} />
                </div>
              </>
            )}
            {mode === 'passphrase' && (
              <>
                <RangeField label={s.words} value={pp.words} min={3} max={12} onChange={setPpKey('words')} />
                <div className="field">
                  <label htmlFor="pw-sep">{s.separator}</label>
                  <select id="pw-sep" value={pp.separator} onChange={(e) => setPpKey('separator')(e.target.value)}>
                    {SEPARATORS.map((sep) => (
                      <option key={sep} value={sep}>
                        {s.separators[sep === ' ' ? 'space' : sep === '' ? 'none' : sep]}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="check-field">
                  <input type="checkbox" checked={pp.capitalize} onChange={(e) => setPpKey('capitalize')(e.target.checked)} />
                  {s.capitalize}
                </label>
                <label className="check-field">
                  <input type="checkbox" checked={pp.number} onChange={(e) => setPpKey('number')(e.target.checked)} />
                  {s.addNumber}
                </label>
                <small className="field-hint">{s.passphraseHint}</small>
              </>
            )}
            {mode === 'pin' && <RangeField label={s.length} value={pinLength} min={4} max={12} onChange={setPinLength} />}
            <div className="field">
              <label htmlFor="pw-count">{s.count}</label>
              <select id="pw-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} credits="eff" how={s.how} faq={s.faq} />
    </section>
  );
}
