/**
 * Full-size overlay that moves a before/after split: press or drag anywhere.
 * A native range only drags from its thumb on touch, so pointer events drive
 * the value and the range input stays for keyboard and screen readers.
 */
export default function SplitSlider({ value, onChange, label, className, step = 1 }) {
  const update = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const percent = ((event.clientX - rect.left) / rect.width) * 100;
    onChange(Math.min(100, Math.max(0, percent)));
  };

  return (
    <div
      className="split-slider"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        update(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) update(event);
      }}
    >
      <input
        type="range"
        className={className}
        min={0}
        max={100}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
