import { useRef } from 'react';

const MIN = 0.03;
const CORNERS = ['nw', 'ne', 'se', 'sw'];

/**
 * Crop box over an image. Drag inside to move, drag a corner to resize.
 * `ratio` (width / height, in pixels) locks the proportions; null = free.
 * The rect is in fractions of the image: { x, y, w, h }.
 *
 * @param {object} props
 * @param {string} props.src
 * @param {number} props.imageWidth
 * @param {number} props.imageHeight
 * @param {{x,y,w,h}} props.rect
 * @param {number|null} props.ratio
 * @param {(rect) => void} props.onChange
 * @param {{ box: string, corner: string }} props.labels
 */
export default function CropEditor({ src, imageWidth, imageHeight, rect, ratio, onChange, labels }) {
  const stageRef = useRef(null);
  const drag = useRef(null);
  // Fraction-space aspect: w/h in fractions that gives `ratio` in pixels.
  const fractionRatio = ratio ? ratio * (imageHeight / imageWidth) : null;

  const clamp = (r) => {
    const w = Math.min(1, Math.max(MIN, r.w));
    const h = Math.min(1, Math.max(MIN, r.h));
    return { w, h, x: Math.min(1 - w, Math.max(0, r.x)), y: Math.min(1 - h, Math.max(0, r.y)) };
  };

  function start(event, mode) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, x: event.clientX, y: event.clientY, box: stageRef.current.getBoundingClientRect(), origin: rect };
  }

  function move(event) {
    const d = drag.current;
    if (!d) return;
    const dx = (event.clientX - d.x) / d.box.width;
    const dy = (event.clientY - d.y) / d.box.height;
    const o = d.origin;
    if (d.mode === 'move') {
      onChange(clamp({ ...o, x: o.x + dx, y: o.y + dy }));
      return;
    }
    // Corner resize: the opposite corner stays put.
    const west = d.mode.includes('w');
    const north = d.mode.includes('n');
    const right = o.x + o.w;
    const bottom = o.y + o.h;
    let w = Math.max(MIN, west ? o.w - dx : o.w + dx);
    let h = Math.max(MIN, north ? o.h - dy : o.h + dy);
    if (fractionRatio) {
      // Follow whichever axis moved more, derive the other.
      if (Math.abs(dx) >= Math.abs(dy)) h = w / fractionRatio;
      else w = h * fractionRatio;
    }
    // Keep inside the image.
    const maxW = west ? right : 1 - o.x;
    const maxH = north ? bottom : 1 - o.y;
    if (w > maxW) {
      w = maxW;
      if (fractionRatio) h = w / fractionRatio;
    }
    if (h > maxH) {
      h = maxH;
      if (fractionRatio) w = h * fractionRatio;
    }
    onChange({ w, h, x: west ? right - w : o.x, y: north ? bottom - h : o.y });
  }

  const end = () => {
    drag.current = null;
  };

  const style = { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` };

  return (
    <div ref={stageRef} className="crop-editor" style={{ aspectRatio: `${imageWidth} / ${imageHeight}`, '--crop-aspect': imageWidth / imageHeight }}>
      <img src={src} alt="" draggable={false} />
      <div
        className="crop-box"
        style={style}
        role="group"
        aria-label={labels.box}
        onPointerDown={(event) => start(event, 'move')}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <span className="crop-box__grid" aria-hidden="true" />
        {CORNERS.map((corner) => (
          <span
            key={corner}
            className={`crop-box__handle crop-box__handle--${corner}`}
            aria-hidden="true"
            title={labels.corner}
            onPointerDown={(event) => start(event, corner)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          />
        ))}
        <span className="crop-box__size" aria-hidden="true">
          {Math.round(rect.w * imageWidth)} × {Math.round(rect.h * imageHeight)}
        </span>
      </div>
    </div>
  );
}
