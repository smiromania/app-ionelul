import { useEffect, useRef, useState } from 'react';
import { TbAccessible, TbRefresh, TbX } from 'react-icons/tb';
import useAccessibility, { DEFAULTS, applyAccessibility, resetAccessibility, setAccessibility } from '../hooks/useAccessibility';
import useI18n from '../i18n/useI18n';

const TOGGLES = ['contrast', 'links', 'spacing', 'font', 'motion', 'focus'];

/**
 * A round button fixed to a corner of the screen that opens a dialog with
 * display options. The native <dialog> traps focus, closes on Escape and
 * keeps the page behind it inert.
 */
export default function AccessibilityMenu() {
  const { t } = useI18n();
  const s = t.a11y;
  const settings = useAccessibility();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef(null);

  // Saved options apply once the page is on screen, and again on every change.
  useEffect(() => {
    applyAccessibility(settings);
  }, [settings]);

  function show() {
    dialogRef.current?.showModal();
    setOpen(true);
  }

  const changed = JSON.stringify(settings) !== JSON.stringify(DEFAULTS);

  return (
    <>
      <button type="button" className="a11y-fab" onClick={show} aria-haspopup="dialog" aria-expanded={open} title={s.open}>
        <TbAccessible aria-hidden="true" />
        <span className="visually-hidden">{s.open}</span>
        {changed && <span className="a11y-fab__dot" aria-hidden="true" />}
      </button>

      <dialog
        ref={dialogRef}
        className="a11y-dialog"
        aria-labelledby="a11y-title"
        onClose={() => setOpen(false)}
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      >
        <div className="a11y-dialog__body">
          <header className="a11y-dialog__head">
            <h2 id="a11y-title">{s.title}</h2>
            <button type="button" className="icon-btn" onClick={() => dialogRef.current?.close()}>
              <TbX aria-hidden="true" />
              <span className="visually-hidden">{s.close}</span>
            </button>
          </header>
          <p className="field-hint">{s.intro}</p>

          <fieldset className="a11y-group">
            <legend>{s.textSize}</legend>
            <div className="segmented" role="radiogroup" aria-label={s.textSize}>
              {[0, 1, 2].map((size) => (
                <label key={size} className={settings.size === size ? 'active' : ''}>
                  <input
                    type="radio"
                    name="a11y-size"
                    className="visually-hidden"
                    checked={settings.size === size}
                    onChange={() => setAccessibility({ size })}
                  />
                  {s.sizes[size]}
                </label>
              ))}
            </div>
          </fieldset>

          <ul className="a11y-switches">
            {TOGGLES.map((key) => (
              <li key={key}>
                <label className="a11y-switch">
                  <input type="checkbox" role="switch" checked={settings[key]} onChange={(event) => setAccessibility({ [key]: event.target.checked })} />
                  <span className="a11y-switch__track" aria-hidden="true" />
                  <span className="a11y-switch__text">
                    <strong>{s[key]}</strong>
                    <small>{s[`${key}Hint`]}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>

          <div className="tool-actions">
            <button type="button" className="social-btn" onClick={resetAccessibility} disabled={!changed}>
              <TbRefresh aria-hidden="true" /> {s.reset}
            </button>
          </div>
          <p className="field-hint">{s.saved}</p>
        </div>
      </dialog>
    </>
  );
}
