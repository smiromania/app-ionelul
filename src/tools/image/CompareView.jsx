import { useEffect, useMemo, useState } from 'react';
import SplitSlider from '../../components/tool/SplitSlider';
import { needsConversion, toBrowserImage } from '../../components/tool/browserImage';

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
  // HEIC and JXL blobs are swapped for PNG copies where the browser can't show them.
  const [shown, setShown] = useState({ before: null, after: null });
  useEffect(() => {
    let live = true;
    const show = (blob) => (blob && needsConversion(blob) ? toBrowserImage(blob).catch(() => blob) : blob);
    Promise.all([show(before), show(after)]).then(([b, a]) => live && setShown({ before: b, after: a }));
    return () => {
      live = false;
    };
  }, [before, after]);
  const urls = useMemo(
    () => ({
      before: shown.before ? URL.createObjectURL(shown.before) : null,
      after: shown.after ? URL.createObjectURL(shown.after) : null,
    }),
    [shown],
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
      <SplitSlider className="bgr-stage__slider" value={split} onChange={setSplit} label={labels.compare} />
    </div>
  );
}
