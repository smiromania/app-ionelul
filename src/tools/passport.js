/**
 * Passport / ID photo geometry and rendering.
 *
 * Specs give the photo size and the allowed head height, measured from the
 * chin to the top of the head (hair included). The chin and eyes come from
 * face landmarks; the top of the head from the person mask produced by the
 * background remover, so the head height is measured, not guessed.
 */

/** Photo size and head height (chin to crown), in mm. */
export const PRESETS = {
  'ro-passport': { w: 35, h: 45, headMin: 32, headMax: 36 },
  schengen: { w: 35, h: 45, headMin: 32, headMax: 36 },
  uk: { w: 35, h: 45, headMin: 29, headMax: 34 },
  us: { w: 51, h: 51, headMin: 25, headMax: 35 },
  canada: { w: 50, h: 70, headMin: 31, headMax: 36 },
  china: { w: 33, h: 48, headMin: 28, headMax: 33 },
  'form-3x4': { w: 30, h: 40, headMin: 22, headMax: 27 },
};

export const BACKGROUNDS = { white: '#ffffff', grey: '#e8eaed', blue: '#d9e7f5', original: null };

/** Share of the space left above/below the head that goes above it. */
const TOP_SHARE = 0.36;
export const OUTPUT_DPI = 600;

/**
 * Head measurements in source pixels.
 * @param {object} landmarks  From faceLandmarks().
 * @param {Uint8Array|null} mask  Person mask (0-255) at width x height, or null.
 */
export function measureHead(landmarks, mask, width, height) {
  const { chin, forehead, eyes, left, right } = landmarks;
  const faceWidth = Math.abs(right.x - left.x);
  const centerX = (left.x + right.x) / 2;
  let crownY = null;
  if (mask) {
    // Topmost foreground row in a band around the face's centre line.
    const x0 = Math.max(0, Math.round(centerX - faceWidth * 0.3));
    const x1 = Math.min(width - 1, Math.round(centerX + faceWidth * 0.3));
    for (let y = 0; y < Math.min(height, forehead.y) && crownY == null; y++) {
      const row = y * width;
      for (let x = x0; x <= x1; x += 2) {
        if (mask[row + x] > 140) {
          crownY = y;
          break;
        }
      }
    }
  }
  // Without a mask, hair adds roughly a quarter of the chin-forehead span.
  crownY ??= forehead.y - (chin.y - forehead.y) * 0.28;
  const tilt = (Math.atan2(landmarks.eyesRight.y - landmarks.eyesLeft.y, landmarks.eyesRight.x - landmarks.eyesLeft.x) * 180) / Math.PI;
  return { centerX, crownY, chinY: chin.y, eyesY: eyes.y, headPx: chin.y - crownY, tilt };
}

/**
 * Where the head lands on the photo, in mm, for the current adjustments.
 * @param {{ scale: number, offsetX: number, offsetY: number }} adjust
 *   scale multiplies the head height; offsets move the head, in mm.
 */
export function layout(preset, adjust) {
  const head = ((preset.headMin + preset.headMax) / 2) * adjust.scale;
  const top = (preset.h - head) * TOP_SHARE + adjust.offsetY;
  return { head, top, bottom: top + head, centerX: preset.w / 2 + adjust.offsetX };
}

/**
 * Renders the photo.
 * @param {HTMLCanvasElement} person  Source with the new background applied.
 * @param {object} head       From measureHead().
 * @param {object} preset
 * @param {object} adjust     { scale, offsetX, offsetY, straighten }
 * @param {number} dpi
 * @param {string} background CSS colour behind everything (for edges).
 */
export function renderPhoto(person, head, preset, adjust, dpi, background) {
  const mm = dpi / 25.4;
  const out = document.createElement('canvas');
  out.width = Math.round(preset.w * mm);
  out.height = Math.round(preset.h * mm);
  const ctx = out.getContext('2d');
  ctx.fillStyle = background ?? '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = 'high';

  const place = layout(preset, adjust);
  const scale = (place.head * mm) / head.headPx; // output px per source px
  // Anchor: the top of the head, centred on the face.
  ctx.translate(place.centerX * mm, place.top * mm);
  if (adjust.straighten) ctx.rotate((-head.tilt * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.translate(-head.centerX, -head.crownY);
  ctx.drawImage(person, 0, 0);
  return out;
}

/**
 * Copies of the photo on a sheet, with thin cut lines between them.
 * @param {{ w: number, h: number }} sheet  mm
 * @returns {{ canvas: HTMLCanvasElement, count: number }}
 */
export function renderSheet(photo, preset, sheet, dpi) {
  const mm = dpi / 25.4;
  const gap = 3;
  const margin = 4;
  const cols = Math.max(1, Math.floor((sheet.w - 2 * margin + gap) / (preset.w + gap)));
  const rows = Math.max(1, Math.floor((sheet.h - 2 * margin + gap) / (preset.h + gap)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sheet.w * mm);
  canvas.height = Math.round(sheet.h * mm);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const usedW = cols * preset.w + (cols - 1) * gap;
  const usedH = rows * preset.h + (rows - 1) * gap;
  const x0 = (sheet.w - usedW) / 2;
  const y0 = (sheet.h - usedH) / 2;
  ctx.strokeStyle = '#b8bcc0';
  ctx.lineWidth = Math.max(1, mm * 0.1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (x0 + c * (preset.w + gap)) * mm;
      const y = (y0 + r * (preset.h + gap)) * mm;
      ctx.drawImage(photo, x, y, preset.w * mm, preset.h * mm);
      ctx.strokeRect(x, y, preset.w * mm, preset.h * mm);
    }
  }
  return { canvas, count: cols * rows };
}
