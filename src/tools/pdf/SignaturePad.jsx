import { useEffect, useRef } from 'react';

const WIDTH = 900;
const HEIGHT = 300;

/**
 * Freehand signature canvas. Points are smoothed with quadratic curves
 * through midpoints, and line width follows pointer speed a little, so it
 * reads like ink rather than a polyline.
 *
 * @param {object} props
 * @param {string} props.color
 * @param {number} props.width   Base stroke width in canvas px.
 * @param {(canvas: HTMLCanvasElement, hasInk: boolean) => void} props.onChange
 * @param {number} props.clearSignal  Changing it clears the pad.
 * @param {string} props.label
 */
export default function SignaturePad({ color, width, onChange, clearSignal, label }) {
  const canvasRef = useRef(null);
  const stroke = useRef(null);
  const hasInk = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    canvas.getContext('2d').clearRect(0, 0, WIDTH, HEIGHT);
    hasInk.current = false;
    onChange(canvas, false);
    // onChange is a fresh closure each render; clearing only follows the signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearSignal]);

  const point = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT,
      t: event.timeStamp,
    };
  };

  function onPointerDown(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    stroke.current = { last: p, mid: p, width };
    const ctx = canvasRef.current.getContext('2d');
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function onPointerMove(event) {
    if (!stroke.current) return;
    const p = point(event);
    const { last, mid } = stroke.current;
    const distance = Math.hypot(p.x - last.x, p.y - last.y);
    if (distance < 1.5) return;
    const speed = distance / Math.max(1, p.t - last.t);
    // Faster strokes get thinner, like a real pen; eased to avoid jumps.
    const target = width * Math.max(0.45, Math.min(1.25, 1.3 - speed * 0.35));
    const lineWidth = stroke.current.width * 0.7 + target * 0.3;
    const nextMid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };

    const ctx = canvasRef.current.getContext('2d');
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(mid.x, mid.y);
    ctx.quadraticCurveTo(last.x, last.y, nextMid.x, nextMid.y);
    ctx.stroke();

    stroke.current = { last: p, mid: nextMid, width: lineWidth };
    hasInk.current = true;
  }

  function onPointerUp() {
    if (!stroke.current) return;
    stroke.current = null;
    hasInk.current = true;
    onChange(canvasRef.current, true);
  }

  return (
    <canvas
      ref={canvasRef}
      width={WIDTH}
      height={HEIGHT}
      className="signature-pad"
      aria-label={label}
      role="img"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
