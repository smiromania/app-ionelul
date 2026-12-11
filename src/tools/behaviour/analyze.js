/**
 * The temporal CNN of a bachelor thesis on behaviour analysis, run in the browser.
 *
 * Same pipeline as the Python version (cnn_temporal.py): MediaPipe finds the
 * face, the face box plus a 25% margin is cut out, resized to 112 px and
 * normalised with the ImageNet mean/std. Five such crops, taken every second
 * video frame, are stacked into 15 channels so the network sees movement;
 * the window then slides by two crops. The network ends in a sigmoid: the
 * probability that the sequence shows atypical behaviour.
 *
 * The PyTorch checkpoint was exported to ONNX (public/models/behaviour/) and runs
 * on ONNX Runtime: on WebGPU when the browser has it, else on the CPU (WASM).
 * Nothing leaves the device.
 */
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import { vision } from '../faces';
import { FRAME_SKIP, SEQ_LEN } from './verdict';

const MODEL_URL = '/models/behaviour/behaviour_temporal.onnx';
const SIZE = 112;
const MARGIN = 0.25;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/* global __ORT_VERSION__ -- set by vite.config.js */
const ORT_VERSION = __ORT_VERSION__;
// The WebGPU build of ONNX Runtime (27 MB) is over Cloudflare's 25 MiB file limit: it comes from jsDelivr.
const ORT_WEBGPU_WASM = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/ort-wasm-simd-threaded.asyncify.wasm`;

let landmarkerPromise = null;
let sessionPromise = null;
/** Where each model runs, for the page to show: 'gpu' or 'cpu'. */
export const engines = { face: null, model: null };

// Stays on the CPU: MediaPipe's GPU (WebGL) path was slower here, reading frames back from the GPU.
function getLandmarker() {
  landmarkerPromise ??= vision()
    .then((fileset) =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: '/models/face/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 1,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
    )
    .then((landmarker) => {
      engines.face = 'cpu';
      return landmarker;
    })
    .catch((error) => {
      landmarkerPromise = null;
      throw error;
    });
  return landmarkerPromise;
}

async function webgpuSession() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('no WebGPU adapter');
  // A software adapter (SwiftShader) was 8x slower than the CPU path.
  if (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter) throw new Error('software WebGPU adapter');
  const ort = await import('onnxruntime-web/webgpu');
  ort.env.wasm.wasmPaths = { wasm: ORT_WEBGPU_WASM };
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ['webgpu'] });
  return { ort, session, engine: 'gpu' };
}

async function wasmSession() {
  const ort = await import('onnxruntime-web/wasm');
  ort.env.wasm.wasmPaths = { wasm: '/onnxruntime/ort-wasm-simd-threaded.wasm' };
  // A 1.7 MB model: one thread is plenty and keeps the main thread free of worker setup.
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] });
  return { ort, session, engine: 'cpu' };
}

/** The CNN on WebGPU, else on the CPU (WebAssembly). */
function getSession({ cpu = false } = {}) {
  sessionPromise ??= (cpu ? wasmSession() : webgpuSession().catch((error) => {
    console.warn('CNN on WebGPU unavailable, using the CPU', error);
    return wasmSession();
  }))
    .then((runtime) => {
      engines.model = runtime.engine;
      return runtime;
    })
    .catch((error) => {
      sessionPromise = null;
      throw error;
    });
  return sessionPromise;
}

/** Loads the face landmarker and the CNN. */
export const loadModels = () => Promise.all([getLandmarker(), getSession()]);

/** Face box in pixels, as crop_face() in Python computes it, or null when too small. */
function faceBox(points, w, h) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const x1 = Math.max(0, Math.trunc((minX - MARGIN) * w));
  const x2 = Math.min(w, Math.trunc((maxX + MARGIN) * w));
  const y1 = Math.max(0, Math.trunc((minY - MARGIN) * h));
  const y2 = Math.min(h, Math.trunc((maxY + MARGIN) * h));
  if (x2 - x1 < 20 || y2 - y1 < 20) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Bilinear resize to 112 px with OpenCV's pixel-centre mapping, then normalisation, as CHW floats. */
function toTensor({ data, width, height }) {
  const out = new Float32Array(3 * SIZE * SIZE);
  const sx = width / SIZE;
  const sy = height / SIZE;
  const plane = SIZE * SIZE;
  for (let dy = 0; dy < SIZE; dy++) {
    const fy = Math.min(Math.max((dy + 0.5) * sy - 0.5, 0), height - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, height - 1);
    const wy = fy - y0;
    for (let dx = 0; dx < SIZE; dx++) {
      const fx = Math.min(Math.max((dx + 0.5) * sx - 0.5, 0), width - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, width - 1);
      const wx = fx - x0;
      const a = (y0 * width + x0) * 4;
      const b = (y0 * width + x1) * 4;
      const c = (y1 * width + x0) * 4;
      const d = (y1 * width + x1) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = data[a + ch] * (1 - wx) + data[b + ch] * wx;
        const bottom = data[c + ch] * (1 - wx) + data[d + ch] * wx;
        const value = Math.round(top * (1 - wy) + bottom * wy) / 255;
        out[ch * plane + dy * SIZE + dx] = (value - MEAN[ch]) / STD[ch];
      }
    }
  }
  return out;
}

/**
 * Feeds frames one at a time: finds the face, keeps the last five crops and,
 * once five are in, scores them. Missing faces reset the window, as in Python.
 */
export async function createScorer() {
  const [landmarker, loaded] = await loadModels();
  let runtime = loaded;
  let window = [];

  // A GPU that fails mid-run (lost device, driver bug) hands over to the CPU for good.
  async function infer(input) {
    const run = ({ ort, session }) => session.run({ frames: new ort.Tensor('float32', input, [1, SEQ_LEN * 3, SIZE, SIZE]) });
    try {
      return await run(runtime);
    } catch (error) {
      if (runtime.engine !== 'gpu') throw error;
      console.warn('CNN on WebGPU failed, switching to the CPU', error);
      sessionPromise = null;
      runtime = await getSession({ cpu: true });
      return run(runtime);
    }
  }

  return {
    reset() {
      window = [];
    },
    /**
     * @param {HTMLCanvasElement | OffscreenCanvas} canvas  a whole frame (a 2D canvas)
     * @returns {Promise<{ points, box, prob: number | null } | null>} null when no face is found
     */
    async score(canvas) {
      const points = landmarker.detect(canvas).faceLandmarks?.[0];
      if (!points) {
        window = [];
        return null;
      }
      const box = faceBox(points, canvas.width, canvas.height);
      if (!box) {
        window = [];
        return null;
      }
      const pixels = canvas.getContext('2d').getImageData(box.x, box.y, box.w, box.h);
      window.push(toTensor(pixels));
      if (window.length < SEQ_LEN) return { points, box, prob: null };
      const input = new Float32Array(SEQ_LEN * 3 * SIZE * SIZE);
      window.forEach((frame, i) => input.set(frame, i * frame.length));
      window = window.slice(2);
      const { prob } = await infer(input);
      return { points, box, prob: prob.data[0] };
    },
  };
}

/**
 * Scores a whole video file, every second frame, like predict_video() in Python.
 * @returns {Promise<{ fps: number, duration: number, points: Array<{ sec: number, prob: number }> }>}
 */
export async function analyzeVideo(file, { onProgress, signal } = {}) {
  const mb = await import('mediabunny');
  const scorer = await createScorer();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    // An unknown container (AVI, WMV...) throws here; an unknown codec just can't be decoded.
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track || !(await track.canDecode())) throw Object.assign(new Error('unreadable'), { code: 'unreadable' });
    const [duration, stats] = await Promise.all([input.computeDuration(), track.computePacketStats(120)]);
    const fps = stats.averagePacketRate || 30;
    const total = Math.max(1, Math.round(duration * fps));
    const sink = new mb.CanvasSink(track, { poolSize: 2 });
    const points = [];
    let frame = 0;
    let lastYield = performance.now();
    for await (const { canvas } of sink.canvases()) {
      if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      frame++;
      if (frame % FRAME_SKIP !== 0) continue;
      const result = await scorer.score(canvas);
      if (result?.prob != null) points.push({ sec: frame / fps, prob: result.prob });
      if (performance.now() - lastYield > 100) {
        onProgress?.({ done: Math.min(frame, total), total, points: points.length });
        await new Promise((resolve) => setTimeout(resolve));
        lastYield = performance.now();
      }
    }
    return { fps, duration, points, engines: { ...engines } };
  } finally {
    input.dispose();
  }
}
