/** Collage layout and drawing. Cells are rectangles in fractions of the canvas. */

export const LAYOUTS = ['grid', 'rows', 'columns', 'heroLeft', 'heroTop'];

/** Canvas shapes: width / height, and the long side of the download in px. */
export const SHAPES = {
  square: { ratio: 1, long: 2400 },
  portrait: { ratio: 4 / 5, long: 2400 },
  landscape: { ratio: 16 / 9, long: 2400 },
  story: { ratio: 9 / 16, long: 2400 },
  a4: { ratio: 210 / 297, long: 3508 },
};

export const DEFAULT_COLLAGE = { layout: 'grid', shape: 'square', gap: 2, radius: 3, background: '#ffffff' };

function row(count, y, h, x = 0, w = 1) {
  return Array.from({ length: count }, (_, i) => ({ x: x + (w / count) * i, y, w: w / count, h }));
}

/** Cell rectangles for `n` pictures. The last row of a grid is stretched to fill the width. */
export function layoutCells(layout, n, ratio) {
  if (n <= 0) return [];
  if (n === 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  if (layout === 'rows') return Array.from({ length: n }, (_, i) => ({ x: 0, y: i / n, w: 1, h: 1 / n }));
  if (layout === 'columns') return row(n, 0, 1);
  if (layout === 'heroLeft') {
    const rest = n - 1;
    return [
      { x: 0, y: 0, w: 0.6, h: 1 },
      ...Array.from({ length: rest }, (_, i) => ({ x: 0.6, y: i / rest, w: 0.4, h: 1 / rest })),
    ];
  }
  if (layout === 'heroTop') return [{ x: 0, y: 0, w: 1, h: 0.6 }, ...row(n - 1, 0.6, 0.4)];

  // Grid: pick the column count that makes cells closest to square on this canvas.
  let best = 1;
  let bestScore = Infinity;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const score = Math.abs(Math.log(ratio / (cols / rows)));
    if (score < bestScore) {
      best = cols;
      bestScore = score;
    }
  }
  const rows = Math.ceil(n / best);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const inRow = r === rows - 1 ? n - best * (rows - 1) : best;
    cells.push(...row(inRow, r / rows, 1 / rows));
  }
  return cells;
}

function drawCover(ctx, image, x, y, w, h) {
  const k = Math.max(w / image.width, h / image.height);
  const sw = w / k;
  const sh = h / k;
  ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * Draws the collage at `long` px on its long side (or the preview size).
 * `load` turns a source into a drawable image; one it creates is closed after
 * its cell is drawn, so only one full-size photo is decoded at a time.
 */
export async function renderCollage(sources, settings, long, load = (source) => source) {
  const { ratio } = SHAPES[settings.shape];
  const width = Math.round(ratio >= 1 ? long : long * ratio);
  const height = Math.round(ratio >= 1 ? long / ratio : long);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = settings.background;
  ctx.fillRect(0, 0, width, height);

  const unit = Math.min(width, height) / 100; // 1% of the short side
  const gap = settings.gap * unit;
  const radius = settings.radius * unit;
  const cells = layoutCells(settings.layout, sources.length, ratio);
  for (const [i, cell] of cells.entries()) {
    // Outer cells get a full gap at the canvas edge, inner ones half on each side.
    const x = cell.x * width + gap / 2 + (cell.x === 0 ? gap / 2 : 0);
    const y = cell.y * height + gap / 2 + (cell.y === 0 ? gap / 2 : 0);
    const right = (cell.x + cell.w) * width - gap / 2 - (cell.x + cell.w >= 0.999 ? gap / 2 : 0);
    const bottom = (cell.y + cell.h) * height - gap / 2 - (cell.y + cell.h >= 0.999 ? gap / 2 : 0);
    const w = right - x;
    const h = bottom - y;
    if (w <= 0 || h <= 0) continue;
    const image = await load(sources[i]);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
    ctx.clip();
    drawCover(ctx, image, x, y, w, h);
    ctx.restore();
    if (image !== sources[i]) image.close?.();
  }
  return canvas;
}
