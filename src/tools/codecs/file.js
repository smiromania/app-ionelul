/** Opens videos (demuxed by mediabunny) and animated pictures (ImageDecoder) frame by frame. */
import { decodeFrames, decodeSpeed } from './decode';

const LIMIT = 40_000;
const BENCHMARK_FRAMES = 600;

async function openPicture(file) {
  const decoder = new ImageDecoder({ data: file.stream(), type: file.type });
  await decoder.tracks.ready;
  await decoder.completed;
  const count = Math.min(decoder.tracks.selectedTrack.frameCount, 1000);
  const items = [];
  let time = 0;
  let size;
  for (let i = 0; i < count; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    const duration = (image.duration ?? 0) / 1e6;
    size ??= [image.displayWidth, image.displayHeight];
    items.push({ index: i, key: true, bytes: null, time, duration });
    time += duration;
    image.close();
  }
  return {
    kind: 'picture',
    name: file.name,
    bytes: file.size,
    codec: file.type,
    width: size[0],
    height: size[1],
    duration: time,
    items,
    frame: async (i) => (await decoder.decode({ frameIndex: i })).image,
    close: () => decoder.close(),
  };
}

async function openVideo(file) {
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const config = await track?.getDecoderConfig();
    if (!config) throw new Error('no video track');
    const sink = new mb.EncodedPacketSink(track);
    const items = [];
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      items.push({ index: items.length, key: packet.type === 'key', bytes: packet.byteLength, time: packet.timestamp, duration: packet.duration });
      if (items.length >= LIMIT) break;
    }
    const start = Math.min(...items.map((item) => item.time));

    async function* chunksFrom(index, count) {
      let key = index;
      while (key > 0 && !items[key].key) key--;
      const first = await sink.getKeyPacket(items[key].time);
      let left = count + index - key;
      if (first)
        for await (const packet of sink.packets(first)) {
          yield packet.toEncodedVideoChunk();
          if (--left <= 0) return;
        }
    }

    return {
      kind: 'video',
      name: file.name,
      bytes: file.size,
      codec: config.codec,
      container: await input.getMimeType(),
      width: track.displayWidth,
      height: track.displayHeight,
      duration: Math.max(...items.map((item) => item.time + item.duration)) - start,
      items: items.map((item) => ({ ...item, time: item.time - start })),
      supported: (await VideoDecoder.isConfigSupported(config)).supported,
      async frame(index) {
        const wanted = Math.round(items[index].time * 1e6);
        let best = null;
        for await (const frame of decodeFrames(chunksFrom(index, 1), config)) {
          if (!best || Math.abs(frame.timestamp - wanted) < Math.abs(best.timestamp - wanted)) {
            best?.close();
            best = frame;
          } else frame.close();
        }
        if (!best) throw new Error('no frame');
        return best;
      },
      /** Decoding speed on each kind of decoder; null where the browser has none. */
      async benchmark() {
        const chunks = [];
        for await (const chunk of chunksFrom(0, Math.min(BENCHMARK_FRAMES, items.length))) chunks.push(chunk);
        const out = {};
        for (const hardwareAcceleration of ['prefer-hardware', 'prefer-software']) {
          const wanted = { ...config, hardwareAcceleration };
          out[hardwareAcceleration] = (await VideoDecoder.isConfigSupported(wanted)).supported ? await decodeSpeed(chunks, wanted).catch(() => null) : null;
        }
        return out;
      },
      close: () => input.dispose(),
    };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

export const openFile = (file) => (file.type.startsWith('image/') ? openPicture(file) : openVideo(file));

/** Totals of the frame list. */
export function summarize({ items, duration }) {
  const sized = items.filter((item) => item.bytes != null);
  const mean = (list) => (list.length ? list.reduce((sum, item) => sum + item.bytes, 0) / list.length : null);
  const keys = items.filter((item) => item.key);
  const total = sized.reduce((sum, item) => sum + item.bytes, 0);
  // The busiest second, over a sliding window in time order.
  const ordered = [...sized].sort((a, b) => a.time - b.time);
  let peak = 0;
  let sum = 0;
  let from = 0;
  for (const item of ordered) {
    sum += item.bytes;
    while (item.time - ordered[from].time >= 1) sum -= ordered[from++].bytes;
    peak = Math.max(peak, sum);
  }
  return {
    frames: items.length,
    fps: duration ? items.length / duration : 0,
    keys: keys.length,
    gop: items.length / Math.max(1, keys.length),
    kbps: sized.length && duration ? (total * 8) / duration / 1000 : null,
    peakKbps: sized.length && duration > 1 ? (peak * 8) / 1000 : null,
    keyBytes: mean(sized.filter((item) => item.key)),
    deltaBytes: mean(sized.filter((item) => !item.key)),
    // Shown in another order than stored: the file has B-frames.
    reordered: items.some((item, i) => i && item.time < items[i - 1].time),
  };
}

export function framesCsv({ items }) {
  return `${['frame,type,time_s,duration_s,bytes', ...items.map((item) => [item.index + 1, item.key ? 'key' : 'delta', item.time.toFixed(6), item.duration.toFixed(6), item.bytes ?? ''].join(','))].join('\n')}\n`;
}

/** Draws a frame, or one of its planes as grey: 'picture', 'y', 'u' or 'v'. */
export async function drawPlane(canvas, frame, plane) {
  const { displayWidth: width, displayHeight: height } = frame;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(frame, 0, 0, width, height);
  if (plane === 'picture') return;
  const picture = ctx.getImageData(0, 0, width, height);
  const { data } = picture;
  const { width: w, height: h } = frame.visibleRect;
  const chroma = plane !== 'y';
  if (['I420', 'NV12'].includes(frame.format)) {
    // The values as the decoder wrote them.
    const raw = new Uint8Array(frame.allocationSize());
    const layout = await frame.copyTo(raw);
    const packed = frame.format === 'NV12' && chroma;
    const { offset, stride } = layout[chroma ? (packed ? 1 : plane === 'u' ? 1 : 2) : 0];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const sx = Math.floor((x * w) / width);
        const sy = Math.floor((y * h) / height);
        const at = chroma ? offset + (sy >> 1) * stride + (sx >> 1) * (packed ? 2 : 1) + (packed && plane === 'v' ? 1 : 0) : offset + sy * stride + sx;
        data.fill(raw[at], (y * width + x) * 4, (y * width + x) * 4 + 3);
      }
  } else
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      data.fill(plane === 'y' ? luma : plane === 'u' ? 128 + (data[i + 2] - luma) / 1.8556 : 128 + (data[i] - luma) / 1.5748, i, i + 3);
    }
  ctx.putImageData(picture, 0, 0);
}

export function describeFrame(frame) {
  const { primaries, transfer, matrix, fullRange } = frame.colorSpace;
  return {
    format: frame.format ?? '–',
    coded: `${frame.codedWidth} × ${frame.codedHeight}`,
    display: `${frame.displayWidth} × ${frame.displayHeight}`,
    color: [primaries, transfer, matrix].filter(Boolean).join(' / ') || '–',
    range: fullRange == null ? '–' : fullRange ? 'full' : 'limited',
  };
}
