import { useRef, useState } from 'react';
import { TbX } from 'react-icons/tb';

const MIN = 0.006;

/**
 * Page with redaction boxes. Drag on an empty spot to draw a box; drag a box
 * to move it, its corner to resize; × or Delete removes it.
 * Boxes are fractions of the page as displayed: { id, x, y, w, h }.
 */
export default function RedactStage({ pageUrl, aspect, boxes, color, onAdd, onChange, onRemove, labels }) {
  const stageRef = useRef(null);
  const drag = useRef(null);
  const [draft, setDraft] = useState(null);

  const point = (event) => {
    const rect = stageRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };

  function startDraw(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    drag.current = { mode: 'draw', start: p };
    setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
  }

  function startBox(event, box, mode) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, start: point(event), origin: box };
  }

  function move(event) {
    const d = drag.current;
    if (!d) return;
    const p = point(event);
    if (d.mode === 'draw') {
      setDraft({
        x: Math.min(d.start.x, p.x),
        y: Math.min(d.start.y, p.y),
        w: Math.abs(p.x - d.start.x),
        h: Math.abs(p.y - d.start.y),
      });
      return;
    }
    const o = d.origin;
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (d.mode === 'move') {
      onChange(o.id, {
        x: Math.min(1 - o.w, Math.max(0, o.x + dx)),
        y: Math.min(1 - o.h, Math.max(0, o.y + dy)),
      });
    } else {
      onChange(o.id, {
        w: Math.min(1 - o.x, Math.max(MIN, o.w + dx)),
        h: Math.min(1 - o.y, Math.max(MIN, o.h + dy)),
      });
    }
  }

  function end() {
    const d = drag.current;
    drag.current = null;
    if (d?.mode === 'draw') {
      if (draft && draft.w > MIN && draft.h > MIN) onAdd(draft);
      setDraft(null);
    }
  }

  return (
    <div
      ref={stageRef}
      className="sign-stage redact-stage"
      style={{ aspectRatio: aspect, '--stage-aspect': aspect, '--redact-color': color }}
      onPointerDown={startDraw}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {pageUrl ? <img src={pageUrl} alt={labels.page} draggable={false} /> : <span className="pdf-page__loading" />}
      {boxes.map((box) => (
        <div
          key={box.id}
          className="redact-box"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
          role="button"
          tabIndex={0}
          aria-label={labels.box}
          onPointerDown={(event) => startBox(event, box, 'move')}
          onKeyDown={(event) => {
            if (event.key === 'Delete' || event.key === 'Backspace') {
              event.preventDefault();
              onRemove(box.id);
            }
          }}
        >
          <button
            type="button"
            className="sign-stamp__remove"
            title={labels.remove}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onRemove(box.id)}
          >
            <TbX aria-hidden="true" />
            <span className="visually-hidden">{labels.remove}</span>
          </button>
          <span className="sign-stamp__resize" aria-hidden="true" onPointerDown={(event) => startBox(event, box, 'resize')} />
        </div>
      ))}
      {draft && (
        <div
          className="redact-box redact-box--draft"
          style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}
        />
      )}
    </div>
  );
}
