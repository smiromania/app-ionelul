import { useEffect, useMemo, useState } from 'react';

/**
 * Before/after view: the result on the left, the original on the right,
 * split by a draggable divider (the whole image is the slider).
 *
 * @param {object} props
 * @param {Blob|null} props.before
 * @param {Blob|null} props.after
 * @param {number} props.aspect   width / height
 * @param {{ before: string, after: string, compare: string }} props.labels
 */
export default function CompareView({ before, after, aspect, labels }) {
  const [split, setSplit] = useState(50);
  const urls = useMemo(
    () => ({
      before: before ? URL.createObjectURL(before) : null,
      after: after ? URL.createObjectURL(after) : null,
    }),
    [before, after],
  );
  // Free the previous pair once React has moved on to a new one.
  useEffect(
    () => () => {
      if (urls.before) URL.revokeObjectURL(urls.before);
      if (urls.after) URL.revokeObjectURL(urls.after);
    },
    [urls],
  );

  return (
    <div className="bgr-stage img-compare" style={{ '--split': `${split}%`, '--aspect': aspect, aspectRatio: aspect }}>
      {urls.before && <img src={urls.before} alt="" className="bgr-stage__original" />}
      {urls.after && <img src={urls.after} alt="" className="bgr-stage__result" />}
      <span className="bgr-stage__divider" aria-hidden="true" />
      <span className="bgr-stage__tag bgr-stage__tag--left" aria-hidden="true">
        {labels.after}
      </span>
      <span className="bgr-stage__tag bgr-stage__tag--right" aria-hidden="true">
        {labels.before}
      </span>
      <input
        type="range"
        className="bgr-stage__slider"
        min={0}
        max={100}
        value={split}
        aria-label={labels.compare}
        onChange={(event) => setSplit(Number(event.target.value))}
      />
    </div>
  );
}
