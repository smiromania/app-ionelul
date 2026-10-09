/** Draws a favicon from an image or a letter/emoji, and packs the usual set of icon files. */

export const SIZES = [
  { size: 16, name: 'favicon-16x16.png' },
  { size: 32, name: 'favicon-32x32.png' },
  { size: 48, name: 'favicon-48x48.png' },
  { size: 180, name: 'apple-touch-icon.png' },
  { size: 192, name: 'android-chrome-192x192.png' },
  { size: 512, name: 'android-chrome-512x512.png' },
];
const ICO_SIZES = [16, 32, 48];

export const DEFAULTS = { mode: 'text', text: 'A', textColor: '#ffffff', bg: '#1f6feb', transparent: false, shape: 'rounded', padding: 12 };

/** Halves the picture step by step: one big jump down to 16 px leaves jagged edges. */
function shrink(source, width, height) {
  let canvas = source;
  let w = source.width;
  let h = source.height;
  while (w / 2 >= width && h / 2 >= height) {
    const next = document.createElement('canvas');
    w = Math.floor(w / 2);
    h = Math.floor(h / 2);
    next.width = w;
    next.height = h;
    const ctx = next.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, w, h);
    canvas = next;
  }
  return canvas;
}

function clipShape(ctx, size, shape) {
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  else if (shape === 'rounded') ctx.roundRect(0, 0, size, size, size * 0.22);
  else ctx.rect(0, 0, size, size);
  ctx.clip();
}

/** Paints one icon of `size` px onto a canvas context (the canvas must be size x size). */
export function drawIcon(ctx, size, opts, bitmap) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  clipShape(ctx, size, opts.shape);
  if (!opts.transparent) {
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, size, size);
  }
  const inner = size * (1 - (opts.padding / 100) * 2);
  if (opts.mode === 'image' && bitmap) {
    const scale = Math.min(inner / bitmap.width, inner / bitmap.height);
    const w = Math.max(1, bitmap.width * scale);
    const h = Math.max(1, bitmap.height * scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(shrink(bitmap, w, h), (size - w) / 2, (size - h) / 2, w, h);
  } else if (opts.mode === 'text' && opts.text) {
    const font = (px) => `700 ${px}px system-ui, "Segoe UI", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.font = font(100);
    const measured = ctx.measureText(opts.text);
    const px = Math.min(100 * (inner / measured.width), inner * 1.1);
    ctx.font = font(px);
    ctx.fillStyle = opts.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(opts.text);
    const ascent = m.actualBoundingBoxAscent ?? px * 0.75;
    const descent = m.actualBoundingBoxDescent ?? 0;
    ctx.fillText(opts.text, size / 2, size / 2 + (ascent - descent) / 2);
  }
  ctx.restore();
}

export function renderBlob(size, opts, bitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  drawIcon(canvas.getContext('2d'), size, opts, bitmap);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), 'image/png'));
}

/** An .ico file holding PNG frames (supported by every current browser and Windows). */
export function buildIco(frames) {
  const head = 6 + frames.length * 16;
  const total = frames.reduce((sum, f) => sum + f.bytes.length, head);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, frames.length, true);
  let offset = head;
  frames.forEach((frame, i) => {
    const at = 6 + i * 16;
    out[at] = frame.size >= 256 ? 0 : frame.size;
    out[at + 1] = frame.size >= 256 ? 0 : frame.size;
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, 32, true);
    view.setUint32(at + 8, frame.bytes.length, true);
    view.setUint32(at + 12, offset, true);
    out.set(frame.bytes, offset);
    offset += frame.bytes.length;
  });
  return out;
}

export function manifest(name, color) {
  return JSON.stringify(
    {
      name,
      short_name: name,
      icons: [
        { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
      ],
      theme_color: color,
      background_color: color,
      display: 'standalone',
    },
    null,
    2,
  );
}

export const SNIPPET = `<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">`;

/** Every file of the pack, as { name: bytes } for zipSync. */
export async function buildPack(opts, bitmap, appName) {
  const files = {};
  const frames = [];
  for (const { size, name } of SIZES) {
    const bytes = new Uint8Array(await (await renderBlob(size, opts, bitmap)).arrayBuffer());
    if (size !== 48) files[name] = bytes;
    if (ICO_SIZES.includes(size)) frames.push({ size, bytes });
  }
  files['favicon.ico'] = buildIco(frames);
  const enc = new TextEncoder();
  files['site.webmanifest'] = enc.encode(manifest(appName || 'App', opts.transparent ? '#ffffff' : opts.bg));
  files['snippet.html'] = enc.encode(`${SNIPPET}\n`);
  return files;
}
