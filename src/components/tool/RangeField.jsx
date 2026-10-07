import { useId } from 'react';

/** Labelled slider with its current value and a one-line hint. */
export default function RangeField({ label, hint, value, min, max, step = 1, unit = '', onChange }) {
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <div className="range-field">
      <div className="range-field__head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>
          {value > 0 && min < 0 ? '+' : ''}
          {value}
          {unit}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {hint && (
        <small id={hintId} className="field-hint">
          {hint}
        </small>
      )}
    </div>
  );
}
