import { useEffect, useRef, useState } from 'react';

const LOUPE_SIZE = 116;
const LOUPE_ZOOM = 3;
const NUDGE = 0.004;

/**
 * Drag the four corners of the page on top of the photo. Each handle is a
 * button, so it can also be focused and moved with the arrow keys (Shift for
 * bigger steps). While dragging, a loupe shows the area under the finger.
 *
 * @param {object} props
 * @param {HTMLCanvasElement} props.image  Photo to draw (preview size).
 * @param {Array<{x: number, y: number}>} props.quad  Normalized TL, TR, BR, BL.
 * @param {(quad: Array<{x: number, y: number}>) => void} props.onChange
 * @param {string[]} props.labels  Accessible names for the four handles.
 */
export default function CornerEditor({ image, quad, onChange, labels }) {
  const canvasRef = useRef(null);
  const loupeRef = useRef(null);
  const stageRef = useRef(null);
  const [active, setActive] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
  }, [image]);

  // Loupe: the photo around the active corner, magnified, with a crosshair.
  useEffect(() => {
    if (active === null || !loupeRef.current) return;
    const ctx = loupeRef.current.getContext('2d');
    const { x, y } = quad[active];
    const span = LOUPE_SIZE / LOUPE_ZOOM;
    const stageWidth = stageRef.current.clientWidth;
    const pxPerCss = image.width / stageWidth;
    ctx.fillStyle = '#0a0f0c';
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      image,
      x * image.width - (span / 2) * pxPerCss,
      y * image.height - (span / 2) * pxPerCss,
      span * pxPerCss,
      span * pxPerCss,
      0,
      0,
      LOUPE_SIZE,
      LOUPE_SIZE,
    );
    ctx.strokeStyle = '#8ee019';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LOUPE_SIZE / 2, 0);
    ctx.lineTo(LOUPE_SIZE / 2, LOUPE_SIZE);
    ctx.moveTo(0, LOUPE_SIZE / 2);
    ctx.lineTo(LOUPE_SIZE, LOUPE_SIZE / 2);
    ctx.stroke();
  }, [active, quad, image]);

  const move = (index, x, y) => {
    const next = quad.map((p, i) =>
      i === index ? { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } : p,
    );
    onChange(next);
  };

  const pointerTo = (event, index) => {
    const rect = stageRef.current.getBoundingClientRect();
    move(index, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  };

  const points = quad.map((p) => `${p.x},${p.y}`).join(' ');
  // Loupe sits in the corner away from the finger so it never hides the handle.
  const loupeOnRight = active !== null && quad[active].x < 0.5;

  return (
    <div
      ref={stageRef}
      className="corner-editor"
      // Width follows from the height cap so the photo is never distorted and
      // the handles stay on the pixels they point at.
      style={{
        aspectRatio: `${image.width} / ${image.height}`,
        width: `min(100%, calc(var(--editor-max-height) * ${image.width / image.height}))`,
      }}
    >
      <canvas ref={canvasRef} className="corner-editor__image" aria-hidden="true" />
      <svg className="corner-editor__overlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M0,0 H1 V1 H0 Z M${points.replaceAll(' ', ' L')} Z`} fillRule="evenodd" className="corner-editor__shade" />
        <polygon points={points} className="corner-editor__outline" vectorEffect="non-scaling-stroke" />
      </svg>

      {quad.map((p, index) => (
        <button
          key={labels[index]}
          type="button"
          className={`corner-handle${active === index ? ' corner-handle--active' : ''}`}
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
          aria-label={labels[index]}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            setActive(index);
          }}
          onPointerMove={(event) => {
            if (active === index) pointerTo(event, index);
          }}
          onPointerUp={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
          onKeyDown={(event) => {
            const step = event.shiftKey ? NUDGE * 5 : NUDGE;
            const delta = {
              ArrowLeft: [-step, 0],
              ArrowRight: [step, 0],
              ArrowUp: [0, -step],
              ArrowDown: [0, step],
            }[event.key];
            if (!delta) return;
            event.preventDefault();
            move(index, p.x + delta[0], p.y + delta[1]);
          }}
        />
      ))}

      {active !== null && (
        <canvas
          ref={loupeRef}
          width={LOUPE_SIZE}
          height={LOUPE_SIZE}
          className={`corner-editor__loupe${loupeOnRight ? ' corner-editor__loupe--right' : ''}`}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
