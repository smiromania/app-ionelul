/**
 * Page transition: a sparse wave of green squares rises over the viewport and
 * leaves falling drops behind. Drawn on a throwaway canvas, so it never shifts
 * layout and costs nothing once it ends.
 */

const CELL = 24;
const GAP = 8;
const DURATION = 560;
const OPACITY = 0.85;
const FADE = 0.75;

// Transparency grows logarithmically from the leading edge to the trailing one.
const opacityAt = (f) => OPACITY - FADE * Math.log10(1 + 9 * Math.min(Math.max(f, 0), 1));

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

const hash = (a, b, s) => {
  let h = (a * 374761393 + b * 668265263 + s * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

const inverseEase = (y) => {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 30; k += 1) {
    const mid = (lo + hi) / 2;
    if (ease(mid) < y) lo = mid;
    else hi = mid;
  }
  return lo;
};

const cellColour = (depth, v) => {
  if (depth < 1.2) return v > 0.45 ? '#b8f08a' : null;
  if (depth < 3) return v > 0.7 ? '#72c506' : v > 0.55 ? '#2d5a08' : null;
  return v > 0.93 ? '#4f8a0a' : v > 0.84 ? '#1d3a0a' : null;
};

/**
 * @param {object} opts
 * @param {() => boolean} opts.isReady  True once the next page can render.
 * @param {() => void} opts.onCover     Called once, while the screen is covered and the page is ready.
 * @param {() => void} [opts.onEnd]
 * @returns {{ cancel: () => void, covered: () => boolean }}
 */
export function playMatrixWave({ isReady, onCover, onEnd }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'matrix-wave';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const g = canvas.getContext('2d');

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth;
  const H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cols = Math.ceil(W / CELL);
  const jitter = Array.from({ length: cols }, (_, c) =>
    Math.round(Math.sin(c * 0.45) * 1.6 + Math.sin(c * 0.13 + 1) * 1.2 + Math.random() * 1.4) * CELL);
  const band = H * 1.4;
  const travel = H + band + CELL * 6;
  // Holds midway through the fully covered stretch while the page still loads.
  const hold = inverseEase(((H + CELL * 7) / travel + (band - CELL * 5) / travel) / 2);

  const drops = [];
  let progress = 0;
  let last = performance.now();
  let lastBottom = H + band;
  let didCover = false;
  let frame = 0;

  const finish = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
    onEnd?.();
  };

  const draw = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const ready = didCover || isReady();
    // Slows down, then waits fully covered, if the next page is still loading.
    if (ready) progress += (dt * 1000) / DURATION;
    else progress = Math.min(progress + ((dt * 1000) / DURATION) * (progress < hold * 0.6 ? 1 : 0.35), hold);

    const t = Math.min(progress, 1);
    const top = H + CELL * 3 - ease(t) * travel;
    const bottom = top + band;
    const step = Math.floor(now / 160);
    g.clearRect(0, 0, W, H);
    const body = g.createLinearGradient(0, top, 0, bottom);
    for (let k = 0; k <= 10; k += 1) body.addColorStop(k / 10, `rgba(2, 8, 4, ${opacityAt(k / 10)})`);

    for (let c = 0; c < cols; c += 1) {
      const x = c * CELL;
      const y0 = top + jitter[c];
      const y1 = bottom - jitter[c];
      if (y1 < 0 || y0 > H) continue;
      g.fillStyle = body;
      g.fillRect(x, Math.max(y0, 0), CELL, Math.min(y1, H) - Math.max(y0, 0));
      const r1 = Math.min(Math.ceil(y1 / CELL), Math.ceil(H / CELL));
      for (let r = Math.max(Math.floor(y0 / CELL), 0); r < r1; r += 1) {
        const colour = cellColour((r * CELL - y0) / CELL, hash(c, r, step));
        if (colour) {
          g.globalAlpha = opacityAt((r * CELL - top) / band) / OPACITY;
          g.fillStyle = colour;
          g.fillRect(x + GAP / 2, r * CELL + GAP / 2, CELL - GAP, CELL - GAP);
        }
      }
      if (bottom < lastBottom && bottom < H && hash(c, Math.floor(bottom / CELL), 7) > 0.9) {
        drops.push({
          x: x + GAP / 2,
          y: y1,
          vy: 20 + hash(c, 3, 9) * 90,
          size: CELL - GAP + (hash(c, 5, 1) > 0.5 ? 4 : 0),
          life: 1,
          fade: 0.9 + hash(c, 9, 2) * 1.4,
        });
      }
    }
    g.globalAlpha = 1;
    lastBottom = bottom;

    g.fillStyle = '#72c506';
    for (const d of drops) {
      d.vy += 900 * dt;
      d.y += d.vy * dt;
      d.life -= dt * d.fade * 3;
      if (d.life > 0) {
        g.globalAlpha = d.life;
        g.fillRect(d.x, d.y, d.size, d.size);
      }
    }
    g.globalAlpha = 1;

    if (!didCover && ready && top + CELL * 4 <= 0) {
      didCover = true;
      onCover();
    }
    if (t < 1 || drops.some((d) => d.life > 0 && d.y < H)) frame = requestAnimationFrame(draw);
    else finish();
  };

  frame = requestAnimationFrame(draw);
  return { cancel: finish, covered: () => didCover };
}
