import { useRef } from 'react';
import { TbX } from 'react-icons/tb';

const NUDGE = 0.005;
const MIN_WIDTH = 0.05;

/**
 * One page, large, with its signatures on top. Each signature can be dragged,
 * resized from its corner (keeping its proportions), moved with the arrow keys
 * when focused (Shift for bigger steps), and removed.
 *
 * Positions are fractions of the page as displayed: { x, y, w, h }, top-left.
 *
 * @param {object} props
 * @param {string|null} props.pageUrl   Rendered page image (null while rendering).
 * @param {number} props.aspect         Page width / height.
 * @param {Array<{ id, url, x, y, w, h }>} props.stamps
 * @param {(id: string, rect: object) => void} props.onMove
 * @param {(id: string) => void} props.onRemove
 * @param {{ stamp: string, resize: string, remove: string, page: string }} props.labels
 */
export default function SignStage({ pageUrl, aspect, stamps, onMove, onRemove, labels }) {
  const stageRef = useRef(null);
  const drag = useRef(null);

  const clampRect = (rect) => {
    const w = Math.min(1, Math.max(MIN_WIDTH, rect.w));
    const h = (w / rect.w) * rect.h;
    return {
      w,
      h,
      x: Math.min(1 - w, Math.max(0, rect.x)),
      y: Math.min(1 - h, Math.max(0, rect.y)),
    };
  };

  function start(event, stamp, mode) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = stageRef.current.getBoundingClientRect();
    drag.current = { id: stamp.id, mode, startX: event.clientX, startY: event.clientY, rect, origin: stamp };
  }

  function move(event) {
    const d = drag.current;
    if (!d) return;
    const dx = (event.clientX - d.startX) / d.rect.width;
    const dy = (event.clientY - d.startY) / d.rect.height;
    const o = d.origin;
    if (d.mode === 'move') {
      onMove(d.id, clampRect({ ...o, x: o.x + dx, y: o.y + dy }));
    } else {
      const w = o.w + dx;
      onMove(d.id, clampRect({ x: o.x, y: o.y, w, h: (w / o.w) * o.h }));
    }
  }

  const end = () => {
    drag.current = null;
  };

  function onKey(event, stamp) {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onRemove(stamp.id);
      return;
    }
    const step = event.shiftKey ? NUDGE * 5 : NUDGE;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    onMove(stamp.id, clampRect({ ...stamp, x: stamp.x + delta[0], y: stamp.y + delta[1] }));
  }

  return (
    <div ref={stageRef} className="sign-stage" style={{ aspectRatio: aspect, '--stage-aspect': aspect }}>
      {pageUrl ? <img src={pageUrl} alt={labels.page} draggable={false} /> : <span className="pdf-page__loading" />}
      {stamps.map((stamp) => (
        <div
          key={stamp.id}
          className="sign-stamp"
          style={{
            left: `${stamp.x * 100}%`,
            top: `${stamp.y * 100}%`,
            width: `${stamp.w * 100}%`,
            height: `${stamp.h * 100}%`,
          }}
          role="button"
          tabIndex={0}
          aria-label={labels.stamp}
          onPointerDown={(event) => start(event, stamp, 'move')}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(event) => onKey(event, stamp)}
        >
          <img src={stamp.url} alt="" draggable={false} />
          <button
            type="button"
            className="sign-stamp__remove"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onRemove(stamp.id)}
            title={labels.remove}
          >
            <TbX aria-hidden="true" />
            <span className="visually-hidden">{labels.remove}</span>
          </button>
          <span
            className="sign-stamp__resize"
            aria-hidden="true"
            title={labels.resize}
            onPointerDown={(event) => start(event, stamp, 'resize')}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          />
        </div>
      ))}
    </div>
  );
}
