/**
 * Video side of the watermark remover: frames are decoded with mediabunny
 * (WebCodecs), the marked area of each one is filled (see fill.js) and the
 * video is encoded again as MP4. The sound is kept.
 */
import { blurFill, detectStatic, dilate, maskBounds, smoothFill } from './fill';
import { edgeMap, offsetAt, trackBox } from './track';

const load = () => import('mediabunny');

/** Width the sample frames for automatic detection are compared at. */
const DETECT_WIDTH = 320;
const DETECT_FRAMES = 12;
/** Width frames are tracked at, and the most frames a second looked at. */
const TRACK_WIDTH = 320;
const TRACK_FPS = 15;
/** Frames decoded ahead per AI worker while exporting. */
const LOOKAHEAD = 3;

const even = (value) => Math.max(2, Math.round(value / 2) * 2);

/**
 * Opens `file` for previews. Returns null without a video track, or
 * { decodable: false } when the browser can't decode it.
 */
export async function openVideo(file) {
  const mb = await load();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const [track, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
  if (!track) {
    input.dispose();
    return null;
  }
  if (!(await track.canDecode())) {
    input.dispose();
    return { decodable: false };
  }
  const [duration, stats, start] = await Promise.all([input.computeDuration(), track.computePacketStats(100), track.getFirstTimestamp()]);
  const width = even(track.displayWidth);
  const height = even(track.displayHeight);
  let sink = null;
  let edges = null;
  return {
    decodable: true,
    duration,
    start,
    width,
    height,
    fps: stats.averagePacketRate || 30,
    hasAudio: Boolean(audio),
    /** The frame shown at `time` (seconds from the start), drawn `w` px wide. */
    async frameAt(time, w) {
      sink ??= new mb.CanvasSink(track, { width: even(w), height: even((height / width) * w), fit: 'fill', poolSize: 2 });
      const frame = await sink.getCanvas(start + Math.max(0, Math.min(duration - 0.001, time)));
      return frame?.canvas ?? null;
    },
    /** A static watermark found from frames spread over the video (see detectStatic), at DETECT_WIDTH. */
    async detect() {
      const w = Math.min(DETECT_WIDTH, width);
      const h = even((height / width) * w);
      const probe = new mb.CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 1 });
      const times = Array.from({ length: DETECT_FRAMES }, (_, i) => start + (duration * (i + 0.5)) / DETECT_FRAMES);
      const frames = [];
      for await (const frame of probe.canvasesAtTimestamps(times)) {
        if (!frame) continue;
        frames.push(frame.canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data.slice());
      }
      return { ...detectStatic(frames, w, h), width: w, height: h };
    },
    /**
     * Edge maps of the frames (at most TRACK_FPS a second) at TRACK_WIDTH, for
     * tracking: { width, height, times, maps }. Worked out once per video.
     */
    edges(onProgress) {
      edges ??= (async () => {
        const w = Math.min(TRACK_WIDTH, width);
        const h = even((height / width) * w);
        const reader = new mb.CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 1 });
        const times = [];
        const maps = [];
        for await (const frame of reader.canvases()) {
          const time = frame.timestamp - start;
          if (times.length && time - times[times.length - 1] < 1 / TRACK_FPS - 0.004) continue;
          times.push(time);
          maps.push(edgeMap(frame.canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, w, h));
          onProgress?.(Math.min(1, time / duration));
        }
        return { width: w, height: h, times, maps };
      })().catch((error) => {
        edges = null;
        throw error;
      });
      return edges;
    },
    dispose: () => input.dispose(),
  };
}

/**
 * Follows the area `mask` (0/1 at the edge maps' size) from `time` through
 * [from, to): one { t, dx, dy } per tracked frame, the move from where it is
 * now as fractions of the frame, and how many frames it was really found in.
 */
export function trackArea(edges, mask, time, from, to) {
  const { width, height, times, maps } = edges;
  const box = maskBounds(mask, width, height);
  if (!box) return null;
  const first = Math.max(0, times.findIndex((t) => t >= from - 0.001));
  let last = times.length;
  for (let i = first; i < times.length; i++) if (times[i] >= to - 0.001) { last = i; break; }
  if (last - first < 2) return null;
  let at = first;
  for (let i = first; i < last; i++) if (Math.abs(times[i] - time) < Math.abs(times[at] - time)) at = i;
  // A box of edges at least 8 px each way, so the shape can be told apart.
  const grow = (lo, hi, max) => {
    const missing = Math.max(0, 8 - (hi - lo));
    const a = Math.max(0, lo - Math.ceil(missing / 2));
    return [a, Math.min(max, Math.max(hi, a + 8))];
  };
  const [x0, x1] = grow(box[0], box[2], width);
  const [y0, y1] = grow(box[1], box[3], height);
  const path = trackBox(maps.slice(first, last), width, height, [x0, y0, x1 - x0, y1 - y0], at - first);
  return {
    track: path.map((p, i) => ({ t: times[first + i], dx: (p.x - x0) / width, dy: (p.y - y0) / height })),
    found: path.filter((p) => p.found).length,
    total: path.length,
  };
}

/** Context kept around the marks for each method, in output pixels. */
function contextFor(method, radius, width) {
  if (method === 'ai') return Math.max(48, Math.round(width / 12));
  if (method === 'blur') return radius * 2 + 2;
  return 4;
}

/** Blur radius in output pixels for a 0-100 strength. */
export const blurRadius = (strength, width) => Math.max(2, Math.round((strength / 100) * width * 0.02));

/**
 * One frame through the chain: `mask` (1 = remove, `width` × `height`) is
 * filled by `method` ('smooth' | 'blur' | 'ai'). `inpainter` is the AI worker
 * client (inpaint/client.js), only for 'ai'.
 */
export function createCleaner({ width, height, mask, method, blur = 50, inpainter }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // A watermark's anti-aliased rim is a little wider than the marks.
  const grown = dilate(mask, width, height, Math.max(1, Math.round(width / 640)));
  const radius = blurRadius(blur, width);
  const box = maskBounds(grown, width, height, contextFor(method, radius, width));
  const crop = box && { x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1] };
  const holes = crop && new Uint8Array(crop.w * crop.h);
  if (crop) for (let y = 0; y < crop.h; y++) holes.set(grown.subarray((crop.y + y) * width + crop.x, (crop.y + y) * width + crop.x + crop.w), y * crop.w);

  /** The marked area of the frame on `target`, moved by `shift`, as a job for fill(); null when off the frame. */
  function cut(target, shift) {
    if (!crop) return null;
    const dx = Math.round(shift?.dx ?? 0);
    const dy = Math.round(shift?.dy ?? 0);
    const x0 = Math.max(0, crop.x + dx);
    const y0 = Math.max(0, crop.y + dy);
    const w = Math.min(width, crop.x + dx + crop.w) - x0;
    const h = Math.min(height, crop.y + dy + crop.h) - y0;
    if (w < 2 || h < 2) return null;
    let area = holes;
    if (w !== crop.w || h !== crop.h) {
      // Moved partly off the frame: the part of the marks still on it.
      area = new Uint8Array(w * h);
      const ox = x0 - (crop.x + dx);
      const oy = y0 - (crop.y + dy);
      for (let y = 0; y < h; y++) area.set(holes.subarray((oy + y) * crop.w + ox, (oy + y) * crop.w + ox + w), y * w);
    }
    return { x0, y0, w, h, area, image: target.getImageData(x0, y0, w, h) };
  }

  /** Fills a job's pixels in place. */
  async function fill(job) {
    const { image, area, w, h } = job;
    if (method === 'ai') image.data.set(await inpainter.inpaint(w, h, image.data.slice(), area.slice()));
    else if (method === 'blur') blurFill(image.data, area, w, h, radius);
    else smoothFill(image.data, area, w, h);
    return job;
  }

  return {
    canvas,
    ctx,
    cut,
    fill,
    /** Draws a frame with `draw` and cleans it; `shift` moves the marks by { dx, dy } pixels. */
    async render(draw, shift) {
      ctx.clearRect(0, 0, width, height);
      draw(ctx);
      const job = cut(ctx, shift);
      if (job) {
        await fill(job);
        ctx.putImageData(job.image, job.x0, job.y0);
      }
      return canvas;
    },
  };
}

/**
 * The whole video's chain: `segments` ([{ start, mask, track }], by start,
 * masks 0/1 at `width` × `height`) each clean their stretch of time, the
 * marks moved along their track. render(draw, time) returns the frame.
 * With `ahead` set (see startLookahead), frames already filled in parallel are pasted in.
 */
export function createSegmentRenderer({ width, height, segments, method, blur, inpainter }) {
  const parts = segments.map((segment) => ({ ...segment, cleaner: createCleaner({ width, height, mask: segment.mask, method, blur, inpainter }) }));
  /** The part of the timeline at `time`, and how far its marks have moved. */
  function pick(time) {
    let part = parts[0];
    for (const candidate of parts) if (candidate.start <= time + 1e-6) part = candidate;
    const { dx, dy } = offsetAt(part.track, time);
    return { cleaner: part.cleaner, shift: { dx: dx * width, dy: dy * height } };
  }
  return {
    width,
    height,
    // Only the AI fill is slow enough to be worth filling frames side by side.
    parallel: method === 'ai' && (inpainter?.size ?? 1) > 1,
    workers: inpainter?.size ?? 1,
    pick,
    ahead: null,
    async render(draw, time) {
      const { cleaner, shift } = pick(time);
      const ready = this.ahead && (await this.ahead.take(time));
      if (!ready) return cleaner.render(draw, shift);
      cleaner.ctx.clearRect(0, 0, width, height);
      draw(cleaner.ctx);
      const job = await ready;
      if (job) cleaner.ctx.putImageData(job.image, job.x0, job.y0);
      return cleaner.canvas;
    },
  };
}

/**
 * Decodes the frames a second time, ahead of the encoder, and starts each
 * frame's fill as soon as it is decoded, so several frames are filled at
 * once (one per AI worker). At most `window` frames wait, which caps the
 * memory. `time` is counted as in prepareExport's process().
 * take(time) resolves to that frame's job promise, or null to fill it inline.
 */
async function startLookahead(mb, file, renderer, trim, window) {
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const origin = trim ? 0 : Math.max(0, await track.getFirstTimestamp());
  const tolerance = 0.5 / ((await track.computePacketStats(50)).averagePacketRate || 30);
  const sink = new mb.VideoSampleSink(track);
  const canvas = document.createElement('canvas');
  canvas.width = renderer.width;
  canvas.height = renderer.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const jobs = new Map(); // time -> Promise<job | null>
  let latest = -Infinity;
  let done = false;
  let stopped = false;
  // The decoder (window full) and the encoder (frame not decoded yet) can both be waiting.
  const waiting = new Set();
  const changed = () => {
    for (const resolve of waiting) resolve();
    waiting.clear();
  };
  const waitForChange = () => new Promise((resolve) => waiting.add(resolve));

  (async () => {
    for await (const sample of sink.samples(trim?.start, trim?.end)) {
      try {
        while (jobs.size >= window && !stopped) await waitForChange();
        if (stopped) break;
        const time = sample.timestamp - origin;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        sample.drawWithFit(ctx, { fit: 'fill' });
        const { cleaner, shift } = renderer.pick(time);
        const job = cleaner.cut(ctx, shift);
        const filled = job ? cleaner.fill(job) : Promise.resolve(null);
        filled.catch(() => {});
        jobs.set(time, filled);
        latest = time;
        changed();
      } finally {
        sample.close();
      }
    }
  })()
    .catch((error) => console.error(error))
    .finally(() => {
      done = true;
      input.dispose();
      changed();
    });

  return {
    async take(time) {
      for (;;) {
        for (const key of jobs.keys()) {
          // Frames the encoder skipped would hold the window shut.
          if (key < time - tolerance) jobs.delete(key);
          else if (Math.abs(key - time) <= tolerance) {
            const job = jobs.get(key);
            jobs.delete(key);
            changed();
            return job;
          }
        }
        if (done || stopped || latest > time + tolerance) {
          changed();
          return null;
        }
        await waitForChange();
      }
    },
    stop() {
      stopped = true;
      changed();
    },
  };
}

/**
 * Prepares the export of `file` through `renderer` (createSegmentRenderer) as MP4, cut to `trim`.
 * Returns { run(), cancel() }; run() resolves to { blob, ext }.
 */
export async function prepareExport(file, { renderer, trim, onProgress, onFrame }) {
  const mb = await load();
  const size = { width: renderer.width, height: renderer.height };
  const codec = await mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], size);
  if (!codec) throw Object.assign(new Error('no encoder for that size'), { code: 'unsupported' });
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  let frames = 0;
  const conversion = await mb.Conversion.init({
    input,
    output,
    showWarnings: false,
    trim,
    video: {
      codec,
      quality: mb.QUALITY_HIGH,
      forceTranscode: true,
      processedWidth: size.width,
      processedHeight: size.height,
      process: async (sample) => {
        // Sample times start at the trim start (see mediabunny's Conversion).
        const canvas = await renderer.render((ctx) => sample.drawWithFit(ctx, { fit: 'fill' }), sample.timestamp + (trim?.start ?? 0));
        onFrame?.(++frames);
        return canvas;
      },
    },
  });
  if (!conversion.isValid) {
    input.dispose();
    throw Object.assign(new Error('invalid conversion'), { code: 'unsupported' });
  }
  conversion.onProgress = onProgress;
  return {
    async run() {
      if (renderer.parallel) renderer.ahead = await startLookahead(mb, file, renderer, trim, LOOKAHEAD * renderer.workers);
      try {
        await conversion.execute();
        return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
      } finally {
        renderer.ahead?.stop();
        renderer.ahead = null;
        input.dispose();
      }
    },
    cancel: () => conversion.cancel(),
  };
}
