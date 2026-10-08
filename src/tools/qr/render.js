/**
 * Draws a QR code as SVG: module shapes, finder-pattern ("eye") styles,
 * solid or gradient colours, an optional centred logo and a labelled frame.
 * Everything is in module units, so the SVG scales cleanly to any size.
 */
import qrcode from 'qrcode-generator';

// The library's default encoding keeps only the low byte of each character,
// which garbles anything outside Latin-1 (ș, ț, emoji...). Encode UTF-8.
qrcode.stringToBytes = (text) => Array.from(new TextEncoder().encode(text));

export const DOT_STYLES = ['square', 'rounded', 'dots', 'classy', 'fluid'];
export const EYE_FRAME_STYLES = ['square', 'rounded', 'circle'];
export const EYE_DOT_STYLES = ['square', 'rounded', 'circle'];

/** Share of codewords each level can recover: caps how big a logo can be. */
export const EC_RECOVERY = { L: 0.07, M: 0.15, Q: 0.25, H: 0.3 };

/**
 * @param {string} text
 * @param {'L'|'M'|'Q'|'H'} level
 * @returns {{ count: number, isDark: (row: number, col: number) => boolean }}
 * @throws when the content doesn't fit in a QR code at this level.
 */
export function makeMatrix(text, level) {
  const qr = qrcode(0, level);
  qr.addData(text, 'Byte');
  qr.make();
  return { count: qr.getModuleCount(), isDark: (r, c) => qr.isDark(r, c) };
}

const fmt = (n) => Math.round(n * 1000) / 1000;

function inEye(r, c, n) {
  return (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
}

/** One module at (x, y), shaped according to its dark neighbours. */
function modulePath(style, x, y, dark) {
  const n = dark(-1, 0);
  const s = dark(1, 0);
  const w = dark(0, -1);
  const e = dark(0, 1);
  if (style === 'square') return `M${x} ${y}h1v1h-1z`;
  if (style === 'dots') {
    // Large enough that scanners' binarizers still see a solid module.
    const r = 0.48;
    return `M${fmt(x + 0.5 - r)} ${y + 0.5}a${r} ${r} 0 1 0 ${fmt(2 * r)} 0a${r} ${r} 0 1 0 ${fmt(-2 * r)} 0`;
  }
  // Rounded / fluid / classy round a corner only where both neighbours
  // touching it are light, so adjacent modules still join into one shape.
  const radius = style === 'rounded' ? 0.28 : 0.5;
  const corner = {
    tl: !n && !w,
    tr: !n && !e,
    br: !s && !e,
    bl: !s && !w,
  };
  if (style === 'classy') {
    corner.tr = false;
    corner.bl = false;
  }
  const r = (key) => (corner[key] ? radius : 0);
  const [tl, tr, br, bl] = [r('tl'), r('tr'), r('br'), r('bl')];
  return (
    `M${fmt(x + tl)} ${y}` +
    `H${fmt(x + 1 - tr)}${tr ? `a${tr} ${tr} 0 0 1 ${tr} ${tr}` : ''}` +
    `V${fmt(y + 1 - br)}${br ? `a${br} ${br} 0 0 1 ${-br} ${br}` : ''}` +
    `H${fmt(x + bl)}${bl ? `a${bl} ${bl} 0 0 1 ${-bl} ${-bl}` : ''}` +
    `V${fmt(y + tl)}${tl ? `a${tl} ${tl} 0 0 1 ${tl} ${-tl}` : ''}z`
  );
}

function roundedRect(x, y, w, h, r) {
  return (
    `M${fmt(x + r)} ${y}h${fmt(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${fmt(h - 2 * r)}` +
    `a${r} ${r} 0 0 1 ${-r} ${r}h${fmt(-(w - 2 * r))}a${r} ${r} 0 0 1 ${-r} ${-r}v${fmt(-(h - 2 * r))}` +
    `a${r} ${r} 0 0 1 ${r} ${-r}z`
  );
}

function circle(cx, cy, r) {
  return `M${fmt(cx - r)} ${cy}a${r} ${r} 0 1 0 ${fmt(2 * r)} 0a${r} ${r} 0 1 0 ${fmt(-2 * r)} 0z`;
}

/** Outer 7x7 ring of a finder pattern (drawn with even-odd fill). */
function eyeFramePath(style, x, y) {
  if (style === 'circle') return circle(x + 3.5, y + 3.5, 3.5) + circle(x + 3.5, y + 3.5, 2.5);
  if (style === 'rounded') return roundedRect(x, y, 7, 7, 2.2) + roundedRect(x + 1, y + 1, 5, 5, 1.4);
  return `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z`;
}

/** Inner 3x3 centre of a finder pattern. */
function eyeDotPath(style, x, y) {
  if (style === 'circle') return circle(x + 3.5, y + 3.5, 1.5);
  if (style === 'rounded') return roundedRect(x + 2, y + 2, 3, 3, 0.9);
  return `M${x + 2} ${y + 2}h3v3h-3z`;
}

const escapeXml = (text) =>
  text.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

/**
 * Paint for the modules: a colour or a gradient spanning the whole code.
 * @returns {{ defs: string, fill: string }}
 */
function paint(id, colors, origin, size) {
  if (colors.type === 'solid') return { defs: '', fill: colors.color1 };
  const stops = `<stop offset="0" stop-color="${colors.color1}"/><stop offset="1" stop-color="${colors.color2}"/>`;
  const c = origin + size / 2;
  if (colors.type === 'radial') {
    return {
      defs: `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${c}" cy="${c}" r="${fmt(size * 0.6)}">${stops}</radialGradient>`,
      fill: `url(#${id})`,
    };
  }
  const angle = ((colors.rotation ?? 0) * Math.PI) / 180;
  const dx = (Math.cos(angle) * size) / 2;
  const dy = (Math.sin(angle) * size) / 2;
  return {
    defs:
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(c - dx)}" y1="${fmt(c - dy)}" ` +
      `x2="${fmt(c + dx)}" y2="${fmt(c + dy)}">${stops}</linearGradient>`,
    fill: `url(#${id})`,
  };
}

/**
 * @param {{ count: number, isDark: Function }} matrix
 * @param {object} o
 * @param {number} o.margin                 Quiet zone in modules.
 * @param {string} o.dotStyle
 * @param {string} o.eyeFrameStyle
 * @param {string} o.eyeDotStyle
 * @param {{ type: 'solid'|'linear'|'radial', color1: string, color2: string, rotation: number }} o.colors
 * @param {string|null} o.eyeColor          null = same paint as the modules.
 * @param {string} o.background             CSS colour, or 'transparent'.
 * @param {{ href: string, width: number, height: number, size: number, clear: boolean } | null} o.logo
 *   `size` is the logo's longest side as a share of the code (0-1).
 * @param {{ text: string, color: string, textColor: string } | null} o.frame
 * @returns {string} SVG markup
 */
export function renderSvg(matrix, o) {
  const n = matrix.count;
  const m = o.margin;
  const qrSize = n + 2 * m;

  // Logo box (in module coordinates) and which modules it hides.
  let logoBox = null;
  if (o.logo) {
    const side = n * o.logo.size;
    const ratio = o.logo.width / o.logo.height;
    const w = ratio >= 1 ? side : side * ratio;
    const h = ratio >= 1 ? side / ratio : side;
    logoBox = { x: m + (n - w) / 2, y: m + (n - h) / 2, w, h };
  }
  const hidden = (r, c) => {
    if (!logoBox || !o.logo.clear) return false;
    const pad = 0.6;
    const x = m + c + 0.5;
    const y = m + r + 0.5;
    return (
      x > logoBox.x - pad && x < logoBox.x + logoBox.w + pad && y > logoBox.y - pad && y < logoBox.y + logoBox.h + pad
    );
  };

  const isOn = (r, c) => r >= 0 && c >= 0 && r < n && c < n && matrix.isDark(r, c) && !inEye(r, c, n) && !hidden(r, c);
  let dots = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!isOn(r, c)) continue;
      dots += modulePath(o.dotStyle, m + c, m + r, (dr, dc) => isOn(r + dr, c + dc));
    }
  }

  let eyeFrames = '';
  let eyeDots = '';
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    eyeFrames += eyeFramePath(o.eyeFrameStyle, m + c, m + r);
    eyeDots += eyeDotPath(o.eyeDotStyle, m + c, m + r);
  }

  const modulePaint = paint('qr-fill', o.colors, m, n);
  const eyePaint = o.eyeColor ? { defs: '', fill: o.eyeColor } : modulePaint;

  // Optional frame: a border around the code and a label bar underneath.
  const frame = o.frame?.text ? o.frame : null;
  const border = frame ? 1.2 : 0;
  const labelHeight = frame ? Math.max(4.5, qrSize * 0.16) : 0;
  const width = qrSize + 2 * border;
  const height = qrSize + 2 * border + labelHeight;

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(width)} ${fmt(height)}" shape-rendering="geometricPrecision">`,
    `<defs>${modulePaint.defs}</defs>`,
  ];
  if (frame) {
    // A ring around the code plus the label bar, cut out (even-odd) where
    // the code sits so a transparent background stays transparent.
    const outer = roundedRect(0, 0, width, height, border * 2);
    const hole = `M${border} ${border}v${qrSize}h${qrSize}v${-qrSize}z`;
    parts.push(`<path d="${outer}${hole}" fill="${frame.color}" fill-rule="evenodd"/>`);
  }
  parts.push(`<g transform="translate(${border} ${border})">`);
  if (o.background !== 'transparent') {
    parts.push(`<rect width="${qrSize}" height="${qrSize}" rx="${frame ? fmt(border) : 0}" fill="${o.background}"/>`);
  }
  parts.push(`<path d="${dots}" fill="${modulePaint.fill}"/>`);
  parts.push(`<path d="${eyeFrames}" fill="${eyePaint.fill}" fill-rule="evenodd"/>`);
  parts.push(`<path d="${eyeDots}" fill="${eyePaint.fill}"/>`);
  if (logoBox) {
    parts.push(
      `<image href="${o.logo.href}" x="${fmt(logoBox.x)}" y="${fmt(logoBox.y)}" width="${fmt(logoBox.w)}" ` +
        `height="${fmt(logoBox.h)}" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }
  parts.push('</g>');
  if (frame) {
    const fontSize = labelHeight * 0.48;
    parts.push(
      `<text x="${fmt(width / 2)}" y="${fmt(qrSize + 2 * border + labelHeight / 2)}" fill="${frame.textColor}" ` +
        `font-family="'IBM Plex Sans', Arial, Helvetica, sans-serif" font-weight="700" font-size="${fmt(fontSize)}" ` +
        `letter-spacing="${fmt(fontSize * 0.06)}" text-anchor="middle" dominant-baseline="central">${escapeXml(frame.text)}</text>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}

/** Rasterizes SVG markup to a canvas `size` px wide. */
export function svgToCanvas(svg, size, fillColor) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const image = new Image();
    image.onload = () => {
      const ratio = image.naturalHeight / image.naturalWidth || 1;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = Math.round(size * ratio);
      const ctx = canvas.getContext('2d');
      if (fillColor) {
        ctx.fillStyle = fillColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not render the QR code'));
    };
    image.src = url;
  });
}

/** WCAG relative luminance of a #rrggbb colour. */
export function luminance(hex) {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
