/**
 * Brush touch-ups at preview size: `keep` marks areas restored by hand, `drop`
 * areas erased by hand. compose.applyPaint scales them to any output size.
 */

/** Each step holds two RGBA copies of the preview, so keep the history short. */
const MAX_UNDO = 5;

export function createPaint(width, height) {
  const layers = ['keep', 'drop'].map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  });
  const [keep, drop] = layers;
  const history = [];
  let strokes = 0;

  return {
    keep,
    drop,
    get canUndo() {
      return history.length > 0;
    },
    get isEmpty() {
      return strokes === 0;
    },

    /** Call once at the start of each stroke so it can be undone. */
    begin() {
      strokes++;
      history.push(layers.map((c) => c.getContext('2d').getImageData(0, 0, width, height)));
      if (history.length > MAX_UNDO) history.shift();
    },

    /** One segment of a stroke, in preview pixels. */
    line(from, to, size, mode) {
      const [target, other] = mode === 'restore' ? [keep, drop] : [drop, keep];
      for (const [canvas, op] of [
        [target, 'source-over'],
        [other, 'destination-out'],
      ]) {
        const ctx = canvas.getContext('2d');
        ctx.globalCompositeOperation = op;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = size;
        ctx.strokeStyle = '#000';
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
    },

    undo() {
      const step = history.pop();
      if (!step) return;
      strokes--;
      layers.forEach((c, i) => c.getContext('2d').putImageData(step[i], 0, 0));
    },

    clear() {
      history.length = 0;
      strokes = 0;
      for (const c of layers) c.getContext('2d').clearRect(0, 0, width, height);
    },
  };
}
