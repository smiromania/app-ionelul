/** Text layers drawn over an image: size is a share of the image width, so preview and export match. */

export const FONTS = {
  impact: 'Impact, "Arial Narrow Bold", "Haettenschweiler", sans-serif',
  sans: '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace',
  script: '"Signature Script", "Brush Script MT", cursive',
};

let nextLayer = 1;

export function newLayer(patch = {}) {
  return {
    id: nextLayer++,
    text: '',
    x: 0.5,
    y: 0.5,
    size: 9,
    color: '#ffffff',
    stroke: '#000000',
    strokeWidth: 10, // % of the font size
    font: 'impact',
    bold: false,
    italic: false,
    upper: false,
    rotation: 0,
    opacity: 100,
    ...patch,
  };
}

/** The classic meme: top and bottom captions, white with a black outline. */
export const memeLayers = () => [
  newLayer({ text: 'TOP TEXT', y: 0.1, size: 11, upper: true }),
  newLayer({ text: 'BOTTOM TEXT', y: 0.9, size: 11, upper: true }),
];

function fontString(layer, px) {
  return `${layer.italic ? 'italic ' : ''}${layer.bold ? '700 ' : ''}${px}px ${FONTS[layer.font]}`;
}

function lines(layer) {
  return (layer.upper ? layer.text.toUpperCase() : layer.text).split('\n');
}

/** Width and height (before rotation) of a layer on an image `width` px wide. */
export function measureLayer(ctx, width, layer) {
  const px = (layer.size / 100) * width;
  ctx.save();
  ctx.font = fontString(layer, px);
  const rows = lines(layer);
  const w = Math.max(...rows.map((row) => ctx.measureText(row).width), 1);
  ctx.restore();
  return { w, h: rows.length * px * 1.15, px };
}

export function drawLayers(ctx, width, height, layers) {
  for (const layer of layers) {
    if (!layer.text.trim()) continue;
    const { px } = measureLayer(ctx, width, layer);
    const rows = lines(layer);
    ctx.save();
    ctx.globalAlpha = layer.opacity / 100;
    ctx.translate(layer.x * width, layer.y * height);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.font = fontString(layer, px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    rows.forEach((row, i) => {
      const y = (i - (rows.length - 1) / 2) * px * 1.15;
      if (layer.strokeWidth > 0) {
        ctx.lineWidth = (layer.strokeWidth / 100) * px * 2;
        ctx.strokeStyle = layer.stroke;
        ctx.strokeText(row, 0, y);
      }
      ctx.fillStyle = layer.color;
      ctx.fillText(row, 0, y);
    });
    ctx.restore();
  }
}

/** The topmost layer under a point (fractions of the image), or null. */
export function hitLayer(ctx, width, height, layers, fx, fy) {
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (!layer.text.trim()) continue;
    const { w, h } = measureLayer(ctx, width, layer);
    // Move into the layer's own (unrotated) frame.
    const dx = fx * width - layer.x * width;
    const dy = fy * height - layer.y * height;
    const a = (-layer.rotation * Math.PI) / 180;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= w / 2 + 8 && Math.abs(ly) <= h / 2 + 8) return layer.id;
  }
  return null;
}
