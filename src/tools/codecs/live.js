/** A live loop, as in a video call: picture, encoder, a lossy "network", decoder, screen. */
import { encoderConfig } from './config';
import { drawPattern } from './pattern';

const WINDOW = 1000;

/**
 * `read()` gives the current settings: { family, height, fps, kbps, hardware, layers, loss, repair }.
 * Returns { keyframe(), stop() }.
 */
export function startLive({ video, input, output, read, onStats, onError }) {
  const inCtx = input.getContext('2d', { alpha: false });
  const outCtx = output.getContext('2d', { alpha: false });
  const origin = performance.now();
  const sent = new Map(); // timestamp -> times of the frame on its way
  let events = [];
  let applied = '';
  let encoder;
  let decoder;
  let decoderConfig;
  let running; // the configuration the decoder has now
  let forceKey = true;
  let broken = false;
  let busy = false;
  let stopped = false;
  let timer;
  const totals = { lost: 0, skipped: 0, keys: 0 };
  const log = (kind, data) => events.push({ kind, at: performance.now(), ...data });
  const fail = (error) => {
    if (stopped) return;
    stop();
    onError(error);
  };

  function show(frame) {
    const times = sent.get(frame.timestamp);
    if (output.width !== frame.displayWidth || output.height !== frame.displayHeight) {
      output.width = frame.displayWidth;
      output.height = frame.displayHeight;
    }
    outCtx.drawImage(frame, 0, 0);
    frame.close();
    if (times) log('shown', { encode: times.encoded - times.start, decode: performance.now() - times.encoded });
    for (const key of sent.keys()) if (key <= frame.timestamp) sent.delete(key);
  }

  function receive(chunk, metadata) {
    if (stopped) return;
    const times = sent.get(chunk.timestamp);
    if (times) times.encoded = performance.now();
    const isKey = chunk.type === 'key';
    if (isKey) totals.keys++;
    log('chunk', { bytes: chunk.byteLength });
    if (metadata?.decoderConfig) decoderConfig = metadata.decoderConfig;
    const { loss, repair } = read();
    const layer = metadata?.svc?.temporalLayerId ?? 0;
    if (Math.random() * 100 < loss) {
      totals.lost++;
      // Nothing depends on the upper time layers, so only a lost base frame breaks the picture.
      if (layer === 0) {
        broken = true;
        if (repair) forceKey = true;
      }
      return;
    }
    if (broken && !isKey) return;
    if (isKey) {
      broken = false;
      if (running !== decoderConfig) {
        decoder ??= new VideoDecoder({ output: show, error: fail });
        decoder.configure({ ...decoderConfig, optimizeForLatency: true });
        running = decoderConfig;
      }
    }
    if (decoder?.state === 'configured') decoder.decode(chunk);
  }

  async function step() {
    if (busy || stopped) return;
    busy = true;
    try {
      const { family, height, fps, kbps, hardware, layers } = read();
      const ratio = video?.videoWidth ? video.videoWidth / video.videoHeight : 16 / 9;
      const width = Math.round((height * ratio) / 2) * 2;
      const key = JSON.stringify([family, width, height, fps, kbps, hardware, layers]);
      if (key !== applied) {
        const config = await encoderConfig({ family, width, height, fps, kbps, hardware, layers, latency: 'realtime' });
        if (stopped) return;
        if (!config) {
          fail(Object.assign(new Error('unsupported'), { code: 'unsupported' }));
          return;
        }
        encoder ??= new VideoEncoder({ output: receive, error: fail });
        encoder.configure(config);
        applied = key;
        forceKey = true;
        Object.assign(input, { width, height });
      }
      if (encoder.encodeQueueSize > 2) {
        totals.skipped++;
        return;
      }
      const now = performance.now();
      if (video) inCtx.drawImage(video, 0, 0, width, height);
      else drawPattern(inCtx, width, height, (now - origin) / 1000);
      const frame = new VideoFrame(input, { timestamp: Math.round((now - origin) * 1000) });
      sent.set(frame.timestamp, { start: now });
      encoder.encode(frame, { keyFrame: forceKey });
      forceKey = false;
      frame.close();
    } catch (error) {
      fail(error);
    } finally {
      busy = false;
    }
  }

  let next = performance.now();
  const loop = () => {
    if (stopped) return;
    step();
    next = Math.max(next + 1000 / read().fps, performance.now());
    timer = setTimeout(loop, next - performance.now());
  };
  loop();

  const stats = setInterval(() => {
    const now = performance.now();
    events = events.filter((event) => now - event.at < WINDOW);
    const shown = events.filter((event) => event.kind === 'shown' && Number.isFinite(event.encode));
    const mean = (key) => (shown.length ? shown.reduce((sum, event) => sum + event[key], 0) / shown.length : null);
    const chunks = events.filter((event) => event.kind === 'chunk');
    onStats({ ...totals, kbps: (chunks.reduce((sum, event) => sum + event.bytes, 0) * 8) / WINDOW, fps: shown.length, encode: mean('encode'), decode: mean('decode'), broken });
  }, 500);

  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearInterval(stats);
    for (const codec of [encoder, decoder]) if (codec && codec.state !== 'closed') codec.close();
  }
  return {
    keyframe() {
      forceKey = true;
    },
    stop,
  };
}
