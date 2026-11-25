/**
 * Video side of the watermark remover: frames are decoded with mediabunny
 * (WebCodecs), the marked area of each one is filled (see fill.js) and the
 * video is encoded again as MP4. The sound is kept.
 */
import { blurFill, detectStatic, dilate, maskBounds, smoothFill } from './fill';

const load = () => import('mediabunny');

/** Width the sample frames for automatic detection are compared at. */
const DETECT_WIDTH = 320;
const DETECT_FRAMES = 12;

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
    dispose: () => input.dispose(),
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

  return {
    canvas,
    async render(draw) {
      ctx.clearRect(0, 0, width, height);
      draw(ctx);
      if (!crop) return canvas;
      const image = ctx.getImageData(crop.x, crop.y, crop.w, crop.h);
      if (method === 'ai') {
        const filled = await inpainter.inpaint(crop.w, crop.h, image.data.slice(), holes.slice());
        image.data.set(filled);
      } else if (method === 'blur') blurFill(image.data, holes, crop.w, crop.h, radius);
      else smoothFill(image.data, holes, crop.w, crop.h);
      ctx.putImageData(image, crop.x, crop.y);
      return canvas;
    },
  };
}

/**
 * Prepares the export of `file` through `cleaner` as MP4, cut to `trim`.
 * Returns { run(), cancel() }; run() resolves to { blob, ext }.
 */
export async function prepareExport(file, { cleaner, trim, onProgress, onFrame }) {
  const mb = await load();
  const size = { width: cleaner.canvas.width, height: cleaner.canvas.height };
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
        const canvas = await cleaner.render((ctx) => sample.drawWithFit(ctx, { fit: 'fill' }));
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
      try {
        await conversion.execute();
        return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
      } finally {
        input.dispose();
      }
    },
    cancel: () => conversion.cancel(),
  };
}
