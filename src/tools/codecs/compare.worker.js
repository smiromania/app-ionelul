/** Encodes the same clip with every chosen setting and measures speed, size and quality. */
import { encoderConfig } from './config';
import { decodeFrames, decodeSpeed, drained } from './decode';
import { drawPattern } from './pattern';
import { luma, psnr, ssim } from './quality';

const BATCH = 12;
const SAMPLES = 40;
const even = (value) => Math.max(2, Math.round(value / 2) * 2);

/** The clip as { width, height, fps, count, draw(ctx) for each frame }. */
async function openSource({ file, height: wanted, seconds, fps: patternFps }) {
  if (!file) {
    const [width, height] = [even((wanted * 16) / 9), wanted];
    const count = Math.round(seconds * patternFps);
    return {
      width,
      height,
      fps: patternFps,
      count,
      async *frames(ctx) {
        for (let i = 0; i < count; i++) {
          drawPattern(ctx, width, height, i / patternFps);
          yield Math.round((i * 1e6) / patternFps);
        }
      },
    };
  }
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const config = await track?.getDecoderConfig();
  if (!config) throw new Error('no video track');
  const sink = new mb.EncodedPacketSink(track);
  const scale = Math.min(1, wanted / Math.min(track.displayWidth, track.displayHeight));
  const [width, height] = [even(track.displayWidth * scale), even(track.displayHeight * scale)];
  const { averagePacketRate } = await track.computePacketStats(120);
  const fps = Math.min(120, Math.max(1, Math.round(averagePacketRate * 100) / 100));
  const length = Math.min(seconds, await input.computeDuration());
  async function* chunks() {
    for await (const packet of sink.packets()) {
      yield packet.toEncodedVideoChunk();
      // A little more than needed, for frames stored out of order.
      if (packet.timestamp > length + 1) return;
    }
  }
  return {
    width,
    height,
    fps,
    count: Math.max(1, Math.round(length * fps)),
    async *frames(ctx) {
      let start;
      for await (const frame of decodeFrames(chunks(), config)) {
        start ??= frame.timestamp;
        const time = frame.timestamp - start;
        if (time < length * 1e6) ctx.drawImage(frame, 0, 0, width, height);
        frame.close();
        if (time >= length * 1e6) return;
        yield time;
      }
    },
  };
}

const board = ({ width, height }) => {
  const canvas = new OffscreenCanvas(width, height);
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true }) };
};
const pixels = (ctx, { width, height }) => luma(ctx.getImageData(0, 0, width, height).data);

/** The original's samples: brightness for the measurements, three pictures to look at. */
async function sampleSource(source) {
  const { canvas, ctx } = board(source);
  const step = Math.max(1, Math.ceil(source.count / SAMPLES));
  const looks = [0, Math.floor(source.count / 2 / step) * step, Math.floor((source.count - 1) / step) * step];
  const samples = new Map();
  const shots = [];
  let i = 0;
  for await (const time of source.frames(ctx)) {
    if (i % step === 0) samples.set(time, { luma: pixels(ctx, source), looks: looks.flatMap((at, slot) => (at === i ? [slot] : [])) });
    if (looks.includes(i)) {
      const shot = await canvas.convertToBlob();
      looks.forEach((at, slot) => {
        if (at === i) shots[slot] = shot;
      });
    }
    i++;
  }
  // The clip can end sooner than its header says.
  for (let slot = 0; slot < 3; slot++) shots[slot] ??= shots.findLast(Boolean);
  return { samples, shots, frames: i };
}

async function encode(source, config, { keySeconds }, onFrame) {
  const { canvas, ctx } = board(source);
  const keyEvery = Math.max(1, Math.round(keySeconds * source.fps));
  const chunks = [];
  let meta;
  let failure;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      if (metadata?.decoderConfig) meta = { ...metadata };
      chunks.push(chunk);
    },
    error: (error) => {
      failure = error;
    },
  });
  // Only the encoder is timed: frames are prepared in batches while the clock is stopped.
  let spent = 0;
  let index = 0;
  let batch = [];
  const run = async () => {
    const started = performance.now();
    for (const frame of batch) {
      if (!failure) encoder.encode(frame, { keyFrame: index % keyEvery === 0 });
      frame.close();
      index++;
    }
    batch = [];
    await drained(encoder);
    spent += performance.now() - started;
    if (failure) throw failure;
  };
  try {
    encoder.configure(config);
    for await (const timestamp of source.frames(ctx)) {
      batch.push(new VideoFrame(canvas, { timestamp, duration: Math.round(1e6 / source.fps) }));
      onFrame(index + batch.length);
      if (batch.length >= BATCH) await run();
    }
    await run();
    const started = performance.now();
    await encoder.flush();
    spent += performance.now() - started;
    if (failure) throw failure;
  } finally {
    batch.forEach((frame) => frame.close());
    if (encoder.state !== 'closed') encoder.close();
  }
  return { chunks, meta, encodeFps: (index * 1000) / spent, frames: index };
}

async function mux(family, chunks, meta, fps) {
  const mb = await import('mediabunny');
  const webm = family === 'vp8' || family === 'vp9';
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: webm ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const track = new mb.EncodedVideoPacketSource(family);
  output.addVideoTrack(track, { frameRate: fps });
  await output.start();
  for (const [i, chunk] of chunks.entries()) await track.add(mb.EncodedPacket.fromEncodedChunk(chunk), i ? undefined : meta);
  await output.finalize();
  return { blob: new Blob([target.buffer], { type: webm ? 'video/webm' : 'video/mp4' }), ext: webm ? 'webm' : 'mp4' };
}

async function measure(source, original, run, onShare) {
  const config = await encoderConfig({ ...run, width: source.width, height: source.height, fps: source.fps });
  if (!config) return { ...run, error: 'unsupported' };
  const { chunks, meta, encodeFps, frames } = await encode(source, config, run, (n) => onShare((n / original.frames) * 0.6));
  const decoder = { ...meta.decoderConfig, codedWidth: source.width, codedHeight: source.height };
  const speed = await decodeSpeed(chunks, decoder);
  onShare(0.7);

  const { canvas, ctx } = board(source);
  const scores = [];
  const shots = [];
  for await (const frame of decodeFrames(chunks, decoder)) {
    const sample = original.samples.get(frame.timestamp);
    if (sample) {
      ctx.drawImage(frame, 0, 0, source.width, source.height);
      const got = pixels(ctx, source);
      scores.push({ time: frame.timestamp / 1e6, psnr: psnr(sample.luma, got), ssim: ssim(sample.luma, got, source.width, source.height) });
      if (sample.looks.length) {
        const shot = await canvas.convertToBlob();
        for (const slot of sample.looks) shots[slot] = shot;
      }
      onShare(0.7 + (0.3 * scores.length) / original.samples.size);
    }
    frame.close();
  }
  const mean = (key) => scores.reduce((sum, score) => sum + score[key], 0) / scores.length;
  const bytes = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  return {
    ...run,
    codec: config.codec,
    bytes,
    frames,
    keyframes: chunks.filter((chunk) => chunk.type === 'key').length,
    dropped: frames - chunks.length,
    realKbps: (bytes * 8 * source.fps) / frames / 1000,
    encodeFps,
    decodeFps: speed.fps,
    psnr: mean('psnr'),
    ssim: mean('ssim'),
    worstPsnr: Math.min(...scores.map((score) => score.psnr)),
    scores,
    shots,
    file: await mux(run.family, chunks, meta, source.fps),
  };
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'compare') return;
  try {
    const source = await openSource(data.source);
    const original = await sampleSource(source);
    self.postMessage({ type: 'source', width: source.width, height: source.height, fps: source.fps, frames: original.frames, shots: original.shots });
    for (const [i, run] of data.runs.entries()) {
      const onShare = (share) => self.postMessage({ type: 'progress', done: i + Math.min(1, share), total: data.runs.length });
      let result;
      try {
        result = await measure(source, original, run, onShare);
      } catch (error) {
        console.warn(run.family, error);
        result = { ...run, error: 'failed' };
      }
      self.postMessage({ type: 'run', result });
      onShare(1);
    }
    self.postMessage({ type: 'result', id: data.id });
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
