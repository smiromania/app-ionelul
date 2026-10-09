/** Draws a text or logo watermark on a canvas, single or tiled. */

export const POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];

export const DEFAULT_WATERMARK = {
  mode: 'text',
  text: '© ionelul.com',
  font: 'sans-serif',
  bold: true,
  color: '#ffffff',
  shadow: true,
  size: 6, // % of the image's short side (text height / logo width)
  opacity: 60,
  rotation: 0,
  position: 'br',
  margin: 3, // % of the short side
  tile: false,
  gap: 120, // % of the mark's size between tiles
};

/** The mark as a canvas (text rendered once at its natural size), or null when empty. */
export function buildMark(s, logo, shortSide) {
  if (s.mode === 'image') {
    if (!logo) return null;
    const w = Math.max(8, Math.round((s.size / 100) * shortSide * 3));
    const h = Math.max(1, Math.round((logo.height / logo.width) * w));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(logo, 0, 0, w, h);
    return canvas;
  }
  if (!s.text.trim()) return null;
  const px = Math.max(8, Math.round((s.size / 100) * shortSide * 1.6));
  const font = `${s.bold ? '700' : '400'} ${px}px ${s.font}`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const lines = s.text.split('\n');
  const pad = Math.round(px * 0.3);
  const width = Math.ceil(Math.max(...lines.map((line) => probe.measureText(line).width))) + pad * 2;
  const height = Math.ceil(lines.length * px * 1.2) + pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.textBaseline = 'top';
  ctx.fillStyle = s.color;
  if (s.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = px * 0.12;
    ctx.shadowOffsetY = px * 0.04;
  }
  lines.forEach((line, i) => ctx.fillText(line, pad, pad + i * px * 1.2));
  return canvas;
}

function anchor(position, width, height, w, h, margin) {
  const col = POSITIONS.indexOf(position) % 3;
  const row = Math.floor(POSITIONS.indexOf(position) / 3);
  return {
    x: col === 0 ? margin : col === 1 ? (width - w) / 2 : width - w - margin,
    y: row === 0 ? margin : row === 1 ? (height - h) / 2 : height - h - margin,
  };
}

/** Draws the mark on `ctx` (an image already painted at width x height). */
export function drawWatermark(ctx, width, height, s, mark) {
  if (!mark) return;
  const short = Math.min(width, height);
  const radians = (s.rotation * Math.PI) / 180;
  ctx.save();
  ctx.globalAlpha = s.opacity / 100;

  if (s.tile) {
    const stepX = mark.width * (1 + s.gap / 100);
    const stepY = mark.height * (1 + s.gap / 100);
    // Rotate around the centre and cover the whole diagonal so no corner stays bare.
    ctx.translate(width / 2, height / 2);
    ctx.rotate(radians);
    const reach = Math.hypot(width, height) / 2;
    let row = 0;
    for (let y = -reach; y < reach; y += stepY, row++) {
      for (let x = -reach + (row % 2 ? stepX / 2 : 0); x < reach; x += stepX) ctx.drawImage(mark, x, y);
    }
  } else {
    const margin = (s.margin / 100) * short;
    // Position the rotated bounding box, then rotate the mark about its own centre.
    const sin = Math.abs(Math.sin(radians));
    const cos = Math.abs(Math.cos(radians));
    const boxW = mark.width * cos + mark.height * sin;
    const boxH = mark.width * sin + mark.height * cos;
    const { x, y } = anchor(s.position, width, height, boxW, boxH, margin);
    ctx.translate(x + boxW / 2, y + boxH / 2);
    ctx.rotate(radians);
    ctx.drawImage(mark, -mark.width / 2, -mark.height / 2);
  }
  ctx.restore();
}
