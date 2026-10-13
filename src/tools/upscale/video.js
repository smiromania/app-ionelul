/**
 * AI video upscaling: mediabunny decodes the video, every frame goes through
 * the Real-ESRGAN worker (4x, then scaled down for 2x), and the result is
 * re-encoded with the browser's video encoder. The sound is copied as it is.
 */
export const MODELS = { general: 'realesr-general-x4v3', anime: 'realesr-animevideov3' };
/** The largest output the browsers' H.264 encoders take. */
export const MAX_OUTPUT = { width: 3840, height: 2160 };

/**
 * Length, display size, frame rate and sound of a video. `decodable` is false
 * when the browser can't decode it (e.g. OpenCV's MPEG-4 "mp4v"); null when
 * there is no video track.
 */
export async function probeVideo(file) {
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const [video, audio, duration] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.computeDuration()]);
    if (!video) return null;
    if (!(await video.canDecode())) return { decodable: false, hasAudio: Boolean(audio) };
    const stats = await video.computePacketStats(100);
    return { decodable: true, duration, width: video.displayWidth, height: video.displayHeight, fps: stats.averagePacketRate || 30, hasAudio: Boolean(audio) };
  } finally {
    input.dispose();
  }
}

const even = (value) => Math.max(2, Math.round(value / 2) * 2);

/** Output size for `scale`, or null when it would pass MAX_OUTPUT. */
export function outputSize(width, height, scale) {
  const size = { width: even(width * scale), height: even(height * scale) };
  const fits = (size.width <= MAX_OUTPUT.width && size.height <= MAX_OUTPUT.height) || (size.width <= MAX_OUTPUT.height && size.height <= MAX_OUTPUT.width);
  return fits ? size : null;
}

/** The upscaling worker, loaded with `model`. `ready` resolves to 'webgpu' or 'wasm'. */
export function createFrameUpscaler(model, { onDownload } = {}) {
  const worker = new Worker(new URL('./videoWorker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  const files = new Map();
  let nextId = 0;
  let readyCallbacks;
  const ready = new Promise((resolve, reject) => (readyCallbacks = { resolve, reject }));

  worker.addEventListener('message', ({ data }) => {
    if (data.type === 'download') {
      files.set(data.url, [data.loaded, data.total]);
      const [loaded, total] = [...files.values()].reduce(([l, t], [a, b]) => [l + a, t + b], [0, 0]);
      onDownload?.(total ? Math.min(1, loaded / total) : 0);
    } else if (data.type === 'ready') readyCallbacks.resolve(data.backend);
    else if (data.type === 'result' || data.type === 'error') {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.type === 'result') request?.resolve(data);
      else if (request) request.reject(new Error(data.message));
      else readyCallbacks.reject(new Error(data.message));
    }
  });
  worker.addEventListener('error', (event) => {
    readyCallbacks.reject(new Error(event.message));
    for (const request of pending.values()) request.reject(new Error(event.message));
    pending.clear();
  });
  worker.postMessage({ type: 'init', model: MODELS[model] });

  return {
    ready,
    /** @returns {Promise<{ width: number, height: number, rgba: Uint8ClampedArray }>} */
    upscale(width, height, rgba) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type: 'upscale', id, width, height, rgba }, [rgba.buffer]);
      });
    },
    terminate() {
      worker.terminate();
      for (const request of pending.values()) request.reject(new Error('cancelled'));
      pending.clear();
    },
  };
}

/** Draws `source` (width x height) through the upscaler into `target`, `scale` times larger. */
export function frameRenderer(upscaler, width, height, scale) {
  const { width: OW, height: OH } = outputSize(width, height, scale) ?? { width: width * scale, height: height * scale };
  const source = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  const big = new OffscreenCanvas(width * 4, height * 4).getContext('2d');
  const out = scale === 4 ? big : new OffscreenCanvas(OW, OH).getContext('2d');
  out.imageSmoothingQuality = 'high';
  return {
    width: OW,
    height: OH,
    /** `draw(ctx)` paints the original frame at width x height; resolves to the upscaled canvas. */
    async render(draw) {
      draw(source);
      const { rgba } = await upscaler.upscale(width, height, source.getImageData(0, 0, width, height).data);
      big.putImageData(new ImageData(rgba, width * 4, height * 4), 0, 0);
      if (out !== big) out.drawImage(big.canvas, 0, 0, OW, OH);
      return out.canvas;
    },
  };
}

/**
 * Prepares the upscale of `file` (`info` from probeVideo).
 * Returns { run(), cancel() }; run() resolves to { blob, ext }.
 */
export async function prepareUpscale(file, info, { upscaler, scale, trim, onProgress, onFrame }) {
  const mb = await import('mediabunny');
  const renderer = frameRenderer(upscaler, info.width, info.height, scale);
  const codec = await mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: renderer.width, height: renderer.height });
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
    copy: { shiftTolerance: Infinity },
    video: {
      codec,
      quality: mb.QUALITY_VERY_HIGH,
      forceTranscode: true,
      processedWidth: renderer.width,
      processedHeight: renderer.height,
      process: async (sample) => {
        const canvas = await renderer.render((ctx) => sample.drawWithFit(ctx, { fit: 'fill' }));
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
