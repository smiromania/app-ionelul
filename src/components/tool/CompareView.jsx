import { useState } from 'react';
import SplitSlider from './SplitSlider';

/**
 * Before/after view: the two images on top of each other, split by a
 * draggable line.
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
      <SplitSlider className="compare-view__range" value={split} onChange={setSplit} label={label} step={0.5} />
    </div>
  );
}
