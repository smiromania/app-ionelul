/**
 * Still frames from a video, decoded with mediabunny (WebCodecs): at a fixed
 * interval, a set number spread over a stretch, every frame, or one at each
 * scene change. Scene changes are found on a small copy of every frame (the
 * mean brightness difference to the previous one), then only those frames
 * are decoded at full size.
 */
const load = () => import('mediabunny');

/** Thumbnails for scene detection: small is enough to see a cut. */
const PROBE_WIDTH = 64;

/** Length, size, frame rate, and whether this browser can decode the video at all. */
export async function openVideo(file) {
  const mb = await load();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) {
    input.dispose();
    return null;
  }
  if (!(await track.canDecode())) {
    input.dispose();
    return { decodable: false };
  }
  const [duration, stats, start] = await Promise.all([input.computeDuration(), track.computePacketStats(100), track.getFirstTimestamp()]);
  return { decodable: true, input, track, duration, start, fps: stats.averagePacketRate || 30, width: track.displayWidth, height: track.displayHeight };
}

/** Evenly spaced times from `start` to `end` (seconds) for each mode, capped at `max`. */
export function plannedTimes({ mode, start, end, every, count, fps }, max) {
  const length = Math.max(0, end - start);
  const times = [];
  if (mode === 'interval') for (let t = start; t < end && times.length < max; t += every) times.push(t);
  else if (mode === 'count') {
    const n = Math.min(max, Math.max(1, count));
    // The middle of n equal parts, so the first and last frames are not the black ones at the edges.
    for (let i = 0; i < n; i++) times.push(start + (length * (i + 0.5)) / n);
  } else if (mode === 'all') for (let i = 0; i < Math.min(max, Math.ceil(length * fps)); i++) times.push(start + i / fps);
  return times;
}

/** How many frames a mode will give (scene changes are only known after a pass). */
export const plannedCount = (options) => (options.mode === 'scenes' ? null : plannedTimes(options, Infinity).length);

/**
 * Times of the scene changes between `start` and `end`: frames whose mean
 * brightness change from the previous frame is over `threshold` (0-255).
 * The first frame always counts as a scene.
 */
export async function sceneTimes(video, { start, end, threshold, max, onProgress, signal }) {
  const mb = await load();
  const sink = new mb.CanvasSink(video.track, { width: PROBE_WIDTH, poolSize: 2 });
  const times = [];
  let previous = null;
  for await (const { canvas, timestamp } of sink.canvases(start, end)) {
    if (signal?.aborted) break;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const luma = new Float32Array(data.length / 4);
    for (let i = 0; i < luma.length; i++) luma[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    let change = Infinity;
    if (previous && previous.length === luma.length) {
      let sum = 0;
      for (let i = 0; i < luma.length; i++) sum += Math.abs(luma[i] - previous[i]);
      change = sum / luma.length;
    }
    if (change > threshold) times.push(timestamp);
    previous = luma;
    onProgress?.(Math.min(1, (timestamp - start) / Math.max(1e-6, end - start)));
    if (times.length >= max) break;
  }
  return times;
}

/**
 * The frames at `times`, `width` px wide (the video's own width when not set),
 * each passed to `onFrame(canvas, timestamp)` as it is decoded.
 */
export async function extractFrames(video, times, { width, onFrame, signal }) {
  const mb = await load();
  const options = width && width < video.width ? { width: Math.round(width), height: Math.round((video.height / video.width) * width), fit: 'fill' } : {};
  const sink = new mb.CanvasSink(video.track, { ...options, poolSize: 1 });
  let i = 0;
  for await (const wrapped of sink.canvasesAtTimestamps(times)) {
    if (signal?.aborted) break;
    if (wrapped) await onFrame(wrapped.canvas, times[i]);
    i++;
  }
}

/** A canvas (element or offscreen) as an image file. */
export function frameBlob(canvas, mime, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: mime, quality });
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Encoding failed'))), mime, quality));
}

/** 75.4 -> "01m15s400", sortable in file names. */
export function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n, d = 2) => String(n).padStart(d, '0');
  return `${h ? `${pad(h)}h` : ''}${pad(m)}m${pad(s)}s${pad(ms % 1000, 3)}`;
}

/** 75.4 -> "1:15.4" for display. */
export function clock(seconds) {
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = (total % 60).toFixed(1).padStart(4, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
