/**
 * Video background removal, frame by frame, in three ways:
 *
 * - `fast`: MediaPipe's selfie segmenter (Apache-2.0, 244 KB, public/models/segment/),
 *   people only, a few milliseconds a frame;
 * - `precise`: ormbg, the background remover's model (any subject, ~45-88 MB,
 *   much slower), through that tool's worker;
 * - `color`: a colour key (green or blue screen, a plain wall): pixels near
 *   the background colour in chroma become transparent, and the colour that
 *   spilled onto the subject's edges is taken out.
 *
 * The AI masks come at the model's size; they are scaled to the frame, eased
 * over time against the previous frame (less flicker) and softened.
 */

const canvas = (width, height) => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
};

/** sRGB to Y, Cb, Cr (BT.601, full range, Cb/Cr centred on 0). */
const toYcc = (r, g, b) => [0.299 * r + 0.587 * g + 0.114 * b, -0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b];

/**
 * The background colour guessed from the frame's border: the most common
 * colour (in 32 levels per channel) of a ring 6% wide, averaged.
 */
export function detectKeyColor({ data, width, height }) {
  const ring = Math.max(2, Math.round(Math.min(width, height) * 0.06));
  const buckets = new Map();
  const step = Math.max(1, Math.floor((width * height) / 60000));
  for (let y = 0; y < height; y += step) {
    const edgeRow = y < ring || y >= height - ring;
    for (let x = 0; x < width; x += edgeRow ? step : 1) {
      if (!edgeRow && x >= ring && x < width - ring) x = width - ring;
      const p = (y * width + x) * 4;
      const key = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3);
      const bucket = buckets.get(key) ?? [0, 0, 0, 0];
      bucket[0] += data[p];
      bucket[1] += data[p + 1];
      bucket[2] += data[p + 2];
      bucket[3]++;
      buckets.set(key, bucket);
    }
  }
  let best = [0, 177, 64, 1];
  for (const bucket of buckets.values()) if (bucket[3] > best[3]) best = bucket;
  return best.slice(0, 3).map((sum) => Math.round(sum / best[3]));
}

export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const rgbToHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/**
 * Colour key, in place: alpha from the chroma distance to `key`, from fully
 * transparent below `tolerance` to opaque past `tolerance + softness`
 * (both 0-100), and `spill` (0-100) of the key's tint taken out of what stays.
 */
export function chromaKey(image, { key, tolerance, softness, spill }) {
  const { data } = image;
  const [, kcb, kcr] = toYcc(...key);
  const klen = Math.hypot(kcb, kcr) || 1;
  const [ux, uy] = [kcb / klen, kcr / klen];
  // Chroma distances run to about 180; the sliders map onto the useful part of that.
  const low = tolerance * 1.2;
  const band = Math.max(1, softness * 1.2);
  const amount = spill / 100;
  for (let p = 0; p < data.length; p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    let [y, cb, cr] = toYcc(r, g, b);
    const distance = Math.hypot(cb - kcb, cr - kcr);
    const alpha = Math.min(1, Math.max(0, (distance - low) / band));
    data[p + 3] = Math.round(data[p + 3] * alpha);
    if (amount && alpha > 0) {
      // Remove the part of the pixel's tint that points towards the key colour.
      const along = cb * ux + cr * uy;
      if (along > 0) {
        cb -= ux * along * amount;
        cr -= uy * along * amount;
        data[p] = y + 1.402 * cr;
        data[p + 1] = y - 0.344136 * cb - 0.714136 * cr;
        data[p + 2] = y + 1.772 * cb;
      }
    }
  }
  return image;
}

let selfiePromise = null;
/** MediaPipe's selfie segmenter in video mode, created once. */
async function selfieSegmenter() {
  selfiePromise ??= (async () => {
    const [{ ImageSegmenter }, { vision }] = await Promise.all([import('@mediapipe/tasks-vision'), import('../faces')]);
    return ImageSegmenter.createFromOptions(await vision(), {
      baseOptions: { modelAssetPath: '/models/segment/selfie_segmenter.tflite', delegate: 'CPU' },
      runningMode: 'VIDEO',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })().catch((error) => {
    selfiePromise = null;
    throw error;
  });
  return selfiePromise;
}

/** The fast model works on at most this many pixels across: more is slower and no sharper. */
const FAST_INPUT = 512;
/** ormbg's input size (as in the background remover). */
const PRECISE_INPUT = 1024;

/**
 * A mask maker for `method` ('fast' or 'precise'). `mask(frame)` resolves to
 * { mask: Uint8Array (0-255), width, height } at the model's size.
 */
export async function createSegmenter(method, { onDownload } = {}) {
  if (method === 'fast') {
    const segmenter = await selfieSegmenter();
    let clock = 0;
    return {
      async mask(frame) {
        const scale = Math.min(1, FAST_INPUT / Math.max(frame.width, frame.height));
        const input = canvas(Math.round(frame.width * scale), Math.round(frame.height * scale));
        input.getContext('2d').drawImage(frame, 0, 0, input.width, input.height);
        // Video mode needs rising timestamps; real ones don't matter here.
        const result = segmenter.segmentForVideo(input, (clock += 33));
        const confidence = result.confidenceMasks[0];
        const values = confidence.getAsFloat32Array();
        const mask = new Uint8Array(values.length);
        for (let i = 0; i < values.length; i++) mask[i] = values[i] * 255;
        const out = { mask, width: confidence.width, height: confidence.height };
        result.close();
        return out;
      },
      dispose() {},
    };
  }
  const { createSegmenter: createWorker } = await import('../background-remover/segmenter');
  const worker = createWorker({ onProgress: ({ loaded, total }) => onDownload?.(total ? loaded / total : 0) });
  const input = canvas(PRECISE_INPUT, PRECISE_INPUT);
  const ctx = input.getContext('2d', { willReadFrequently: true });
  return {
    async mask(frame) {
      ctx.drawImage(frame, 0, 0, PRECISE_INPUT, PRECISE_INPUT);
      return worker.segment(ctx.getImageData(0, 0, PRECISE_INPUT, PRECISE_INPUT));
    },
    dispose: () => worker.terminate(),
  };
}

/**
 * Keeps masks steady from frame to frame and fits them to the frame:
 * `apply(image, { mask, width, height })` writes the alpha of `image` (ImageData).
 * `cutoff` (0-100) moves the edge in or out, `feather` (px) softens it,
 * `steady` (0-100) blends in the previous frame's mask.
 */
export function createMaskFitter({ cutoff, feather, steady }) {
  let previous = null;
  let small = null;
  let big = null;
  return {
    apply(image, { mask, width, height }) {
      const keep = steady / 100;
      const blended = new Uint8ClampedArray(mask.length);
      const usable = previous && previous.length === mask.length;
      const low = (cutoff / 100) * 255 - 48;
      for (let i = 0; i < mask.length; i++) {
        const value = usable ? mask[i] * (1 - keep) + previous[i] * keep : mask[i];
        blended[i] = value;
      }
      previous = blended;
      if (!small || small.width !== width || small.height !== height) small = canvas(width, height);
      const pixels = new ImageData(width, height);
      // A ramp 96 levels wide around the cut-off: a clean but not jagged edge.
      for (let i = 0; i < blended.length; i++) pixels.data[i * 4 + 3] = ((blended[i] - low) / 96) * 255;
      small.getContext('2d').putImageData(pixels, 0, 0);
      if (!big || big.width !== image.width || big.height !== image.height) big = canvas(image.width, image.height);
      const ctx = big.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, big.width, big.height);
      ctx.filter = feather > 0 ? `blur(${feather}px)` : 'none';
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small, 0, 0, big.width, big.height);
      ctx.filter = 'none';
      const alpha = ctx.getImageData(0, 0, big.width, big.height).data;
      for (let p = 3; p < image.data.length; p += 4) image.data[p] = alpha[p];
      return image;
    },
  };
}

/**
 * Paints the cut-out (a canvas with transparency) over the chosen background
 * on `ctx`: 'transparent', 'color', 'blur' (the frame itself, blurred) or
 * 'image' (cover-fitted).
 */
export function composite(ctx, frame, cutout, { kind, color, image, blur }) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  if (kind === 'color') {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
  } else if (kind === 'blur') {
    ctx.filter = `blur(${Math.max(2, Math.round((blur / 100) * Math.max(width, height) * 0.03))}px)`;
    // Drawn slightly larger so the blur doesn't fade in from the edges.
    const pad = Math.round(Math.max(width, height) * 0.04);
    ctx.drawImage(frame, -pad, -pad, width + 2 * pad, height + 2 * pad);
    ctx.filter = 'none';
  } else if (kind === 'image' && image) {
    const scale = Math.max(width / image.width, height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  }
  ctx.drawImage(cutout, 0, 0, width, height);
}

/**
 * One frame through the whole chain: the cut-out of `frame` on `out`.
 * `segmenter` is null for the colour key.
 */
export function createFrameRenderer({ width, height, method, segmenter, key, mask: maskSettings, background }) {
  const work = canvas(width, height);
  const workCtx = work.getContext('2d', { willReadFrequently: true });
  const cut = canvas(width, height);
  const out = canvas(width, height);
  const outCtx = out.getContext('2d');
  const fitter = method === 'color' ? null : createMaskFitter(maskSettings);
  return {
    canvas: out,
    async render(draw) {
      workCtx.clearRect(0, 0, width, height);
      draw(workCtx);
      const image = workCtx.getImageData(0, 0, width, height);
      if (method === 'color') chromaKey(image, key);
      else fitter.apply(image, await segmenter.mask(work));
      cut.getContext('2d').putImageData(image, 0, 0);
      composite(outCtx, work, cut, background);
      return out;
    },
  };
}

/**
 * Prepares the export of `file`: transparent WebM (VP9 with alpha) or MP4
 * on the new background. The sound is kept.
 * Returns { run(), cancel() }; run() resolves to { blob, ext }.
 */
export async function prepareExport(file, { renderer, transparent, trim, onProgress }) {
  const mb = await import('mediabunny');
  const size = { width: renderer.canvas.width, height: renderer.canvas.height };
  const codec = transparent ? ((await mb.canEncodeVideo('vp9', size)) ? 'vp9' : null) : await mb.getFirstEncodableVideoCodec(['avc', 'vp9', 'hevc', 'av1'], size);
  if (!codec) throw Object.assign(new Error('no encoder'), { code: 'unsupported' });
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const target = new mb.BufferTarget();
  const format = transparent ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
  const output = new mb.Output({ format, target });
  const conversion = await mb.Conversion.init({
    input,
    output,
    showWarnings: false,
    trim,
    video: {
      codec,
      quality: mb.QUALITY_HIGH,
      forceTranscode: true,
      alpha: transparent ? 'keep' : 'discard',
      processedWidth: size.width,
      processedHeight: size.height,
      process: (sample) => renderer.render((ctx) => sample.drawWithFit(ctx, { fit: 'fill' })),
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
        return { blob: new Blob([target.buffer], { type: transparent ? 'video/webm' : 'video/mp4' }), ext: transparent ? 'webm' : 'mp4' };
      } finally {
        input.dispose();
      }
    },
    cancel: () => conversion.cancel(),
  };
}
