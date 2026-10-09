/** Builds a logo as an SVG string from a few choices; the PNG is that SVG drawn on a canvas. */

export const FONTS = {
  sans: 'Arial, Helvetica, sans-serif',
  rounded: '"Trebuchet MS", Verdana, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Courier New", Courier, monospace',
  impact: 'Impact, "Arial Black", sans-serif',
};
export const LAYOUTS = ['stacked', 'inline', 'text'];
export const SHAPES = ['circle', 'rounded', 'square', 'hexagon', 'diamond', 'shield', 'none'];

export const PRESETS = {
  forest: { shape: '#2f6b1a', shape2: '#77c800', markColor: '#ffffff', textColor: '#1b3a10', taglineColor: '#5b6b54' },
  ocean: { shape: '#0b3d91', shape2: '#0087a8', markColor: '#ffffff', textColor: '#0b2b66', taglineColor: '#51607a' },
  sunset: { shape: '#c2185b', shape2: '#ff8f00', markColor: '#ffffff', textColor: '#6a1038', taglineColor: '#7d5a66' },
  mono: { shape: '#111111', shape2: '#555555', markColor: '#ffffff', textColor: '#111111', taglineColor: '#666666' },
  royal: { shape: '#4a148c', shape2: '#7c4dff', markColor: '#ffffff', textColor: '#2d0a56', taglineColor: '#6b5b84' },
};

export const DEFAULT_LOGO = {
  name: 'Brand',
  tagline: 'Your tagline here',
  letters: '',
  layout: 'stacked',
  shapeKind: 'circle',
  font: 'sans',
  bold: true,
  spacing: 0,
  gradient: true,
  background: '',
  ...PRESETS.forest,
};

const escapeXml = (text) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

const SHAPE_PATHS = {
  hexagon: 'M50 4 L90 27 V73 L50 96 L10 73 V27 Z',
  diamond: 'M50 3 L97 50 L50 97 L3 50 Z',
  shield: 'M50 4 L90 18 V50 C90 76 70 90 50 97 C30 90 10 76 10 50 V18 Z',
};

/** Up to two capital letters from the name, for the mark in the shape. */
export function initials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 1)).toUpperCase();
}

let measureCtx = null;
function textWidth(text, size, cfg) {
  // The prerender has no canvas; a rough width is enough there and the client measures for real.
  if (typeof document === 'undefined') return text.length * size * 0.56;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = `${cfg.bold ? '700' : '400'} ${size}px ${FONTS[cfg.font]}`;
  return measureCtx.measureText(text).width + Math.max(0, text.length - 1) * cfg.spacing * size * 0.01;
}

function iconSvg(cfg, x, y, size) {
  if (cfg.shapeKind === 'none') return '';
  const fill = cfg.gradient ? 'url(#g)' : cfg.shape;
  const scale = size / 100;
  let shape;
  if (cfg.shapeKind === 'circle') shape = `<circle cx="50" cy="50" r="47" fill="${fill}"/>`;
  else if (cfg.shapeKind === 'square') shape = `<rect x="4" y="4" width="92" height="92" fill="${fill}"/>`;
  else if (cfg.shapeKind === 'rounded') shape = `<rect x="4" y="4" width="92" height="92" rx="24" fill="${fill}"/>`;
  else shape = `<path d="${SHAPE_PATHS[cfg.shapeKind]}" fill="${fill}" stroke-linejoin="round"/>`;
  const letters = cfg.letters.trim() ? cfg.letters.trim().slice(0, 3) : initials(cfg.name);
  const fontSize = letters.length > 2 ? 30 : letters.length === 2 ? 38 : 50;
  const mark = letters
    ? `<text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(FONTS[cfg.font])}" font-weight="${cfg.bold ? 700 : 400}" font-size="${fontSize}" fill="${cfg.markColor}">${escapeXml(letters)}</text>`
    : '';
  return `<g transform="translate(${x} ${y}) scale(${scale})">${shape}${mark}</g>`;
}

/**
 * @returns {{ svg: string, width: number, height: number }}
 */
export function buildLogo(cfg) {
  const pad = 80;
  const nameSize = 150;
  const tagSize = 52;
  const name = cfg.name.trim();
  const tag = cfg.tagline.trim();
  const nameW = name ? textWidth(name, nameSize, cfg) : 0;
  const tagW = tag ? textWidth(tag, tagSize, cfg) : 0;
  const textW = Math.max(nameW, tagW);
  const font = escapeXml(FONTS[cfg.font]);
  const weight = cfg.bold ? 700 : 400;
  const spacing = `${(cfg.spacing * nameSize * 0.01).toFixed(2)}`;
  const tagSpacing = `${(cfg.spacing * tagSize * 0.01).toFixed(2)}`;
  const iconOn = cfg.shapeKind !== 'none';
  const parts = [];
  let width;
  let height;

  const nameEl = (x, y, anchor) =>
    name ? `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${font}" font-weight="${weight}" font-size="${nameSize}" letter-spacing="${spacing}" fill="${cfg.textColor}">${escapeXml(name)}</text>` : '';
  const tagEl = (x, y, anchor) =>
    tag ? `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${font}" font-size="${tagSize}" letter-spacing="${tagSpacing}" fill="${cfg.taglineColor}">${escapeXml(tag)}</text>` : '';

  if (cfg.layout === 'inline' && iconOn) {
    const icon = 300;
    const gap = 60;
    width = Math.round(pad * 2 + icon + (textW ? gap + textW : 0));
    height = icon + pad * 2;
    parts.push(iconSvg(cfg, pad, pad, icon));
    const blockH = (name ? nameSize * 0.75 : 0) + (tag ? (name ? 30 : 0) + tagSize * 0.75 : 0);
    let y = pad + (icon - blockH) / 2 + (name ? nameSize * 0.75 : tagSize * 0.75);
    const x = pad + icon + gap;
    parts.push(nameEl(x, y, 'start'));
    if (name) y += 30 + tagSize * 0.75;
    parts.push(tagEl(x, y, 'start'));
  } else if (cfg.layout === 'stacked' && iconOn) {
    const icon = 380;
    width = Math.round(Math.max(icon, textW) + pad * 2);
    let y = pad;
    parts.push(iconSvg(cfg, (width - icon) / 2, y, icon));
    y += icon + 50 + nameSize * 0.75;
    parts.push(nameEl(width / 2, y, 'middle'));
    if (tag) {
      y += 34 + tagSize * 0.75;
      parts.push(tagEl(width / 2, y, 'middle'));
    }
    height = Math.round(y + pad);
  } else {
    width = Math.round(textW + pad * 2);
    let y = pad + (name ? nameSize * 0.75 : tagSize * 0.75);
    parts.push(nameEl(width / 2, y, 'middle'));
    if (tag) {
      y += (name ? 34 : 0) + tagSize * 0.75;
      parts.push(tagEl(width / 2, y, 'middle'));
    }
    height = Math.round(y + pad);
  }

  width = Math.max(width, 200);
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${cfg.shape}"/><stop offset="1" stop-color="${cfg.shape2}"/></linearGradient></defs>`;
  const back = cfg.background ? `<rect width="100%" height="100%" fill="${cfg.background}"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${back}${parts.join('')}</svg>`;
  return { svg, width, height };
}

/** The SVG drawn at `scale` times its size, as a PNG blob. */
export async function logoPng(svg, width, height, scale = 2) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
