/** Codec strings and support queries for WebCodecs. */

export const VIDEO = ['avc', 'hevc', 'vp8', 'vp9', 'av1'];
export const NAMES = { avc: 'H.264 / AVC', hevc: 'H.265 / HEVC', vp8: 'VP8', vp9: 'VP9', av1: 'AV1' };
export const COLORS = { avc: '#338ced', hevc: '#e76624', vp8: '#00a888', vp9: '#d28e05', av1: '#e24d8b' };
export const AUDIO = [
  ['AAC-LC', 'mp4a.40.2'],
  ['HE-AAC', 'mp4a.40.5'],
  ['Opus', 'opus'],
  ['MP3', 'mp3'],
  ['Vorbis', 'vorbis'],
  ['FLAC', 'flac'],
  ['PCM 16-bit', 'pcm-s16'],
  ['G.711 μ-law', 'ulaw'],
];
export const IMAGES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/jxl', 'image/bmp'];
export const SIZES = [
  ['720p', 1280, 720],
  ['1080p', 1920, 1080],
  ['4K', 3840, 2160],
];
export const LAYERS = ['L1T1', 'L1T2', 'L1T3', 'L2T1', 'L3T3_KEY'];

// The highest luma samples a second of each level, with its number in every family.
const LEVELS = [
  [27_648_000, 0x1f, 93, 31, '05M'],
  [62_668_800, 0x28, 120, 40, '08M'],
  [133_693_440, 0x2a, 123, 41, '09M'],
  [267_386_880, 0x33, 150, 50, '12M'],
  [Infinity, 0x34, 153, 51, '13M'],
];

/** The codec string of a family for a picture size and frame rate. */
export function codecString(family, width, height, fps = 30, { baseline } = {}) {
  const [, avc, hevc, vp9, av1] = LEVELS.find(([rate]) => width * height * fps <= rate);
  const hex = avc.toString(16).toUpperCase();
  return { avc: `avc1.${baseline ? '42E0' : '6400'}${hex}`, hevc: `hvc1.1.6.L${hevc}.B0`, vp8: 'vp8', vp9: `vp09.00.${vp9}.08`, av1: `av01.0.${av1}.08` }[family];
}

const ask = async (Codec, config) => {
  try {
    return Boolean((await Codec.isConfigSupported(config)).supported);
  } catch {
    return false;
  }
};

/** An encoder configuration this browser accepts, or null. H.264 falls back to its baseline profile. */
export async function encoderConfig({ family, width, height, fps, kbps, hardware = 'no-preference', latency = 'quality', mode = 'variable', layers }) {
  for (const baseline of family === 'avc' ? [false, true] : [false]) {
    const config = {
      codec: codecString(family, width, height, fps, { baseline }),
      width,
      height,
      framerate: fps,
      bitrate: kbps * 1000,
      bitrateMode: mode,
      hardwareAcceleration: hardware,
      latencyMode: latency,
      ...(layers && layers !== 'L1T1' ? { scalabilityMode: layers } : {}),
    };
    if (await ask(VideoEncoder, config)) return config;
  }
  return null;
}

/** What this browser can do: video by size, scalability, audio and pictures. */
export async function readSupport() {
  const has = (name) => name in globalThis;
  const prefer = ['prefer-hardware', 'prefer-software'];
  const video = await Promise.all(
    VIDEO.map(async (family) => ({
      family,
      codec: codecString(family, 1920, 1080),
      sizes: await Promise.all(
        SIZES.map(async ([name, width, height]) => {
          const decode = { codec: codecString(family, width, height), codedWidth: width, codedHeight: height };
          const [decHw, decSw] = has('VideoDecoder') ? await Promise.all(prefer.map((hardwareAcceleration) => ask(VideoDecoder, { ...decode, hardwareAcceleration }))) : [false, false];
          const [encHw, encSw] = has('VideoEncoder') ? await Promise.all(prefer.map(async (hardware) => Boolean(await encoderConfig({ family, width, height, fps: 30, kbps: 4000, hardware })))) : [false, false];
          return { name, decHw, decSw, encHw, encSw };
        }),
      ),
      layers: has('VideoEncoder') ? await Promise.all(LAYERS.map(async (layers) => Boolean(await encoderConfig({ family, width: 1280, height: 720, fps: 30, kbps: 2000, layers, latency: 'realtime' })))) : LAYERS.map(() => false),
    })),
  );
  const audio = await Promise.all(
    AUDIO.map(async ([name, codec]) => {
      const config = { codec, sampleRate: codec === 'ulaw' ? 8000 : 48000, numberOfChannels: codec === 'ulaw' ? 1 : 2 };
      return {
        name,
        codec,
        // Vorbis and FLAC need their header to be checked, so only its shape is given.
        decode: has('AudioDecoder') && (await ask(AudioDecoder, ['vorbis', 'flac'].includes(codec) ? { ...config, description: new Uint8Array(42) } : config)),
        encode: has('AudioEncoder') && (await ask(AudioEncoder, { ...config, bitrate: 128000 })),
      };
    }),
  );
  const images = await Promise.all(IMAGES.map(async (type) => ({ type, decode: has('ImageDecoder') && (await ImageDecoder.isTypeSupported(type).catch(() => false)) })));
  const interfaces = ['VideoDecoder', 'VideoEncoder', 'AudioDecoder', 'AudioEncoder', 'ImageDecoder', 'VideoFrame', 'AudioData', 'EncodedVideoChunk', 'EncodedAudioChunk', 'MediaStreamTrackProcessor'].map((name) => ({ name, present: has(name) }));
  return { interfaces, video, audio, images };
}
