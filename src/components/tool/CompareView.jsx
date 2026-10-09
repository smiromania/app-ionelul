import { useState } from 'react';

/**
 * Before/after view: the two images on top of each other, split by a
 * draggable line (a range input, so it works with keyboard and touch too).
 */
export default function CompareView({ before, after, beforeLabel, afterLabel, label }) {
  const [split, setSplit] = useState(50);

  return (
    <div className="compare-view">
      <img src={before} alt="" className="compare-view__img" />
      <img src={after} alt="" className="compare-view__img compare-view__after" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
      <div className="compare-view__line" style={{ left: `${split}%` }} aria-hidden="true" />
      <span className="compare-view__tag compare-view__tag--left">{beforeLabel}</span>
      <span className="compare-view__tag compare-view__tag--right">{afterLabel}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={0.5}
        value={split}
        aria-label={label}
        className="compare-view__range"
        onChange={(event) => setSplit(Number(event.target.value))}
      />
    </div>
  );
}
