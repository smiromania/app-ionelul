/**
 * Follows a marked watermark through a video. The watermark is matched by
 * the shape of its edges (normalised correlation on gradient maps), so a
 * see-through logo is found on any background. Each frame is searched near
 * the last position first; when the match is lost (the watermark jumped to
 * another corner) the whole frame is searched at half size.
 */

/** Luminance gradient magnitude, quantised to 0-255. */
export function edgeMap(rgba, width, height) {
  const luma = new Float32Array(width * height);
  for (let p = 0; p < luma.length; p++) luma[p] = 0.299 * rgba[p * 4] + 0.587 * rgba[p * 4 + 1] + 0.114 * rgba[p * 4 + 2];
  const out = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const dx = luma[p - width + 1] + 2 * luma[p + 1] + luma[p + width + 1] - luma[p - width - 1] - 2 * luma[p - 1] - luma[p + width - 1];
      const dy = luma[p + width - 1] + 2 * luma[p + width] + luma[p + width + 1] - luma[p - width - 1] - 2 * luma[p - width] - luma[p - width + 1];
      out[p] = Math.min(255, (Math.abs(dx) + Math.abs(dy)) / 4);
    }
  }
  return out;
}

/** `map` at half size (2 × 2 means). */
function halve(map, width, height) {
  const w = width >> 1;
  const h = height >> 1;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = 2 * y * width + 2 * x;
      out[y * w + x] = (map[p] + map[p + 1] + map[p + width] + map[p + width + 1]) >> 2;
    }
  }
  return { map: out, width: w, height: h };
}

/** Template prepared for correlation: zero-mean values and their norm. */
function prepare(map, width, [x0, y0, tw, th]) {
  const values = new Float32Array(tw * th);
  let mean = 0;
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) mean += values[y * tw + x] = map[(y0 + y) * width + x0 + x];
  mean /= values.length;
  let norm = 0;
  for (let i = 0; i < values.length; i++) {
    values[i] -= mean;
    norm += values[i] * values[i];
  }
  return { values, tw, th, norm: Math.sqrt(norm) };
}

/** Normalised correlation (-1 to 1) of `tpl` with `map` at (x, y). */
function score(tpl, map, width, x, y) {
  const { values, tw, th, norm } = tpl;
  let sum = 0;
  let sq = 0;
  let cross = 0;
  for (let j = 0; j < th; j++) {
    const row = (y + j) * width + x;
    const trow = j * tw;
    for (let i = 0; i < tw; i++) {
      const v = map[row + i];
      sum += v;
      sq += v * v;
      cross += values[trow + i] * v;
    }
  }
  const n = tw * th;
  const variance = sq - (sum * sum) / n;
  if (variance <= 1e-6 || norm <= 1e-6) return 0;
  return cross / (norm * Math.sqrt(variance));
}

/** Best position of `tpl` in `map` within [x0, x1] × [y0, y1], stepping by `step`. */
function search(tpl, map, width, height, [x0, y0, x1, y1], step = 1) {
  let best = { x: x0, y: y0, score: -Infinity };
  const maxX = Math.min(x1, width - tpl.tw);
  const maxY = Math.min(y1, height - tpl.th);
  for (let y = Math.max(0, y0); y <= maxY; y += step) {
    for (let x = Math.max(0, x0); x <= maxX; x += step) {
      const s = score(tpl, map, width, x, y);
      if (s > best.score) best = { x, y, score: s };
    }
  }
  return best;
}

/** A local match at least this good keeps following; below it the whole frame is searched. */
const LOCAL_OK = 0.55;
/** A match found anywhere in the frame must be at least this good to be taken. */
const GLOBAL_OK = 0.45;
/** Passes over the frames: each one learns the watermark's own edges better (see trackBox). */
const PASSES = 3;

/** `w` × `h` window of `map` at (x, y). */
function crop(map, width, x, y, w, h) {
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) out.set(map.subarray((y + j) * width + x, (y + j) * width + x + w), j * w);
  return out;
}

/**
 * Tracker for the template `edges` (`tw` × `th`), starting at `at`.
 * step(map) returns { x, y, score, found } for the next frame; when nothing
 * matches well enough, the last position is kept (found: false).
 */
function createTracker(edges, tw, th, width, height, at) {
  const tpl = prepare(edges, tw, [0, 0, tw, th]);
  const half = halve(edges, tw, th);
  const small = prepare(half.map, half.width, [0, 0, half.width, half.height]);
  const radius = Math.max(6, Math.round(Math.max(tw, th) * 0.25));
  let last = at;
  return {
    step(map) {
      const near = search(tpl, map, width, height, [last.x - radius, last.y - radius, last.x + radius, last.y + radius]);
      if (near.score >= LOCAL_OK) {
        last = near;
        return { ...near, found: true };
      }
      const halved = halve(map, width, height);
      const coarse = search(small, halved.map, halved.width, halved.height, [0, 0, halved.width, halved.height]);
      const fine = search(tpl, map, width, height, [coarse.x * 2 - 3, coarse.y * 2 - 3, coarse.x * 2 + 3, coarse.y * 2 + 3]);
      const best = fine.score > near.score ? fine : near;
      if (best.score >= GLOBAL_OK) {
        last = best;
        return { ...best, found: true };
      }
      return { x: last.x, y: last.y, score: best.score, found: false };
    },
  };
}

/**
 * Tracks the box `box` = [x, y, width, height] through `maps` (edge maps of
 * consecutive frames, all `width` × `height`), from frame `from` where the
 * box sits, forwards and backwards. Returns one { x, y, found } per frame.
 *
 * The first template also holds the background under the watermark, which
 * changes; after each pass the template becomes the per-pixel median of the
 * windows at the positions found, so only the watermark's own edges remain.
 */
export function trackBox(maps, width, height, box, from) {
  const [, , tw, th] = box;
  let edges = crop(maps[from], width, box[0], box[1], tw, th);
  let out;
  for (let pass = 0; pass < PASSES; pass++) {
    out = new Array(maps.length);
    out[from] = { x: box[0], y: box[1], found: true };
    for (const direction of [1, -1]) {
      const tracker = createTracker(edges, tw, th, width, height, { x: box[0], y: box[1] });
      for (let i = from + direction; i >= 0 && i < maps.length; i += direction) out[i] = tracker.step(maps[i]);
    }
    if (pass === PASSES - 1) break;
    const windows = out.map((p, i) => crop(maps[i], width, p.x, p.y, tw, th));
    const column = new Uint8Array(windows.length);
    edges = new Uint8Array(tw * th);
    for (let k = 0; k < edges.length; k++) {
      for (let i = 0; i < windows.length; i++) column[i] = windows[i][k];
      column.sort();
      edges[k] = column[column.length >> 1];
    }
  }
  return out.map(({ x, y, found }) => ({ x, y, found }));
}

/** Offset { dx, dy } (fractions of the frame) of `track` at `time`: the last sample at or before it, else the first. */
export function offsetAt(track, time) {
  if (!track?.length) return { dx: 0, dy: 0 };
  let lo = 0;
  let hi = track.length - 1;
  if (time < track[0].t) return track[0];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track[mid].t <= time + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return track[lo];
}
