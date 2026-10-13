/**
 * ffmpeg.wasm, for files the browser's own decoders can't read (AVI, WMV, FLV,
 * MPEG-2, HEVC without hardware support…) and containers mediabunny can't write.
 * The core (~10 MB gzipped) is served from public/ffmpeg/ and downloaded once, on
 * first use; the input is read in place (WORKERFS), never uploaded.
 */
const BASE = '/ffmpeg/';
let wasmUrlPromise = null;

/** The core's WASM, un-gzipped into a blob URL. */
function wasmUrl(onDownload) {
  wasmUrlPromise ??= (async () => {
    const response = await fetch(`${BASE}ffmpeg-core.wasm.gz`);
    if (!response.ok) throw new Error(`ffmpeg-core.wasm: HTTP ${response.status}`);
    const total = Number(response.headers.get('Content-Length')) || 0;
    const chunks = [];
    let loaded = 0;
    for (const reader = response.body.getReader(); ; ) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      if (total) onDownload?.(Math.min(1, loaded / total));
    }
    let blob = new Blob(chunks);
    const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    // A server may already have undone the gzip (Content-Encoding).
    if (magic[0] === 0x1f && magic[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
    return URL.createObjectURL(new Blob([blob], { type: 'application/wasm' }));
  })().catch((error) => {
    wasmUrlPromise = null;
    throw error;
  });
  return wasmUrlPromise;
}

/**
 * A loaded ffmpeg with `file` mounted at `input`.
 * `onProgress(stage, share)` reports the core download, then the encode.
 */
export async function open(file, { onProgress } = {}) {
  const { FFmpeg } = await import('@ffmpeg/ffmpeg');
  const ffmpeg = new FFmpeg();
  const log = [];
  ffmpeg.on('log', ({ message }) => log.push(message));
  ffmpeg.on('progress', ({ progress }) => onProgress?.('convert', Math.min(1, Math.max(0, progress))));
  try {
    const wasmURL = await wasmUrl((share) => onProgress?.('download', share));
    await ffmpeg.load({ coreURL: new URL(`${BASE}ffmpeg-core.js`, location.origin).href, wasmURL });
    await ffmpeg.createDir('/in');
    await ffmpeg.mount('WORKERFS', { files: [file] }, '/in');
  } catch (error) {
    ffmpeg.terminate();
    throw error;
  }
  return {
    input: `/in/${file.name}`,
    /** Runs ffmpeg; resolves to its exit code and the log of that run. */
    async exec(args) {
      log.length = 0;
      const code = await ffmpeg.exec(['-hide_banner', ...args]);
      return { code, log: log.join('\n') };
    },
    readFile: (name) => ffmpeg.readFile(name),
    close: () => ffmpeg.terminate(),
  };
}

/** Container, codecs, size and length, read from ffmpeg's description of the input. */
export function describe(log) {
  const time = log.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const video = log.match(/Stream #\S+.*?: Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})/);
  const audio = log.match(/Stream #\S+.*?: Audio: (\w+)/);
  const container = log.match(/Input #0, ([\w,]+), from/);
  return {
    container: container?.[1].split(',')[0] ?? null,
    duration: time ? Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]) : 0,
    videoCodec: video?.[1] ?? null,
    width: video ? Number(video[2]) : 0,
    height: video ? Number(video[3]) : 0,
    audioCodec: audio?.[1] ?? null,
  };
}
