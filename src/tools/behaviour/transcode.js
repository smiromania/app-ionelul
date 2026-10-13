/**
 * Re-encodes a video the browser can't decode (e.g. MPEG-4 Part 2 "mp4v" from
 * OpenCV, AVI, WMV) with ffmpeg.wasm, into a codec it can: H.264 when the
 * browser has it, VP8 otherwise. Every frame is kept, at the same size and
 * rate, so the analysis sees the same frames.
 *
 * The core (~10 MB gzipped) is served from public/ffmpeg/ and downloaded once,
 * on first use; the file is read in place (WORKERFS), never uploaded.
 */
import { FFmpeg } from '@ffmpeg/ffmpeg';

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

async function canDecodeH264() {
  try {
    return (await VideoDecoder.isConfigSupported({ codec: 'avc1.42E01F' })).supported;
  } catch {
    return false;
  }
}

/**
 * @param {File} file
 * @param {{ onProgress?: (stage: 'download' | 'convert', share: number) => void, signal?: AbortSignal }} options
 * @returns {Promise<File>} the converted video
 */
export async function transcode(file, { onProgress, signal } = {}) {
  const ffmpeg = new FFmpeg();
  const abort = () => ffmpeg.terminate();
  signal?.addEventListener('abort', abort);
  try {
    const [wasmURL, h264] = await Promise.all([wasmUrl((share) => onProgress?.('download', share)), canDecodeH264()]);
    await ffmpeg.load({ coreURL: new URL(`${BASE}ffmpeg-core.js`, location.origin).href, wasmURL });
    ffmpeg.on('progress', ({ progress }) => onProgress?.('convert', Math.min(1, Math.max(0, progress))));
    await ffmpeg.createDir('/in');
    await ffmpeg.mount('WORKERFS', { files: [file] }, '/in');
    const out = h264 ? 'out.mp4' : 'out.webm';
    const codec = h264
      ? ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p']
      : ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-crf', '6', '-b:v', '8M'];
    // passthrough: no frame is dropped or duplicated, so frame numbers match the original.
    const code = await ffmpeg.exec(['-i', `/in/${file.name}`, '-map', '0:v:0', '-an', '-fps_mode', 'passthrough', ...codec, out]);
    if (code !== 0) throw Object.assign(new Error(`ffmpeg exited with ${code}`), { code: 'unreadable' });
    const data = await ffmpeg.readFile(out);
    const name = `${file.name.replace(/\.[^.]+$/, '')}.${h264 ? 'mp4' : 'webm'}`;
    return new File([data], name, { type: h264 ? 'video/mp4' : 'video/webm' });
  } catch (error) {
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    ffmpeg.terminate();
  }
}
