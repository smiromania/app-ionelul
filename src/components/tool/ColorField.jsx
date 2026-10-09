import { useState, useSyncExternalStore } from 'react';
import { TbColorPicker } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { parse, toHex } from '../../tools/color';

const subscribe = () => () => {};

/**
 * Colour input: type any CSS colour (hex, rgb, hsl, oklch, names...) or use
 * the system picker, plus the screen eyedropper where the browser has one.
 */
export default function ColorField({ id, label, value, onChange }) {
  const { t } = useI18n();
  const c = t.colorCommon;
  const [text, setText] = useState(() => toHex(value));
  const [shown, setShown] = useState(value);
  const [invalid, setInvalid] = useState(false);

  // A new colour from outside (picker, swap, suggestion) replaces the text.
  if (shown !== value) {
    setShown(value);
    setText(toHex(value));
    setInvalid(false);
  }

  const commit = (color) => {
    setShown(color);
    onChange(color);
  };

  // Client-only, so the prerendered HTML matches the first render.
  const hasEyeDropper = useSyncExternalStore(subscribe, () => 'EyeDropper' in window, () => false);

  return (
    <div className="field color-field">
      <label htmlFor={id}>{label}</label>
      <div className="color-field__row">
        <input
          type="color"
          className="color-field__swatch"
          aria-label={c.picker}
          value={toHex({ ...value, a: 1 })}
          onChange={(e) => {
            const color = parse(e.target.value);
            setText(e.target.value);
            setInvalid(false);
            commit(color);
          }}
        />
        <input
          id={id}
          value={text}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          aria-invalid={invalid}
          onChange={(e) => {
            setText(e.target.value);
            const color = parse(e.target.value);
            setInvalid(!color);
            if (color) commit(color);
          }}
        />
        {hasEyeDropper && (
          <button
            type="button"
            className="icon-btn"
            title={c.eyedropper}
            onClick={async () => {
              try {
                const { sRGBHex } = await new window.EyeDropper().open();
                const color = parse(sRGBHex);
                setText(sRGBHex);
                setInvalid(false);
                commit(color);
              } catch {
                // Cancelled.
              }
            }}
          >
            <TbColorPicker aria-hidden="true" />
            <span className="visually-hidden">{c.eyedropper}</span>
          </button>
        )}
      </div>
      {invalid && <small className="field-hint color-field__error">{c.invalid}</small>}
    </div>
  );
}
