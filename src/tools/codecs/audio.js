/** Encodes sound with AudioEncoder at several bitrates, and times both directions. */
const RATE = 48000;
const BLOCK = 4800;
export const AUDIO_TESTS = { opus: { codec: 'opus', name: 'Opus' }, aac: { codec: 'mp4a.40.2', name: 'AAC-LC' } };

/** Ten seconds of chords with a beat, for when there is no file. */
export function testSound() {
  const length = RATE * 10;
  const [left, right] = [new Float32Array(length), new Float32Array(length)];
  const chords = [
    [220, 277.18, 329.63],
    [196, 246.94, 293.66],
    [174.61, 220, 261.63],
    [196, 246.94, 392],
  ];
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    const beat = t % 0.5;
    const tone = chords[Math.floor(t / 1.25) % 4].reduce((sum, hz, k) => sum + Math.sin(2 * Math.PI * hz * t + k) + 0.3 * Math.sin(4 * Math.PI * hz * t), 0);
    const hat = (((i * 16807) % 2147483647) / 2147483647 - 0.5) * Math.exp(-beat * 60);
    left[i] = 0.12 * tone + 0.25 * hat;
    right[i] = 0.12 * tone * (0.8 + 0.2 * Math.sin(t * 3)) + 0.2 * hat;
  }
  return { left, right };
}

export async function encodeSound({ left, right }, kind, kbps) {
  const config = { codec: AUDIO_TESTS[kind].codec, sampleRate: RATE, numberOfChannels: 2, bitrate: kbps * 1000 };
  if (!(await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) return { kind, kbps, error: 'unsupported' };
  const chunks = [];
  let meta;
  let failure;
  const onError = (error) => {
    failure = error;
  };
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      if (metadata?.decoderConfig) meta = { ...metadata };
      chunks.push(chunk);
    },
    error: onError,
  });
  const seconds = left.length / RATE;
  let started = performance.now();
  try {
    encoder.configure(config);
    for (let at = 0; at < left.length && !failure; at += BLOCK) {
      const frames = Math.min(BLOCK, left.length - at);
      const data = new Float32Array(frames * 2);
      data.set(left.subarray(at, at + frames), 0);
      data.set(right.subarray(at, at + frames), frames);
      const block = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfChannels: 2, numberOfFrames: frames, timestamp: Math.round((at / RATE) * 1e6), data });
      encoder.encode(block);
      block.close();
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (failure) throw failure;
  const encodeSpeed = (seconds * 1000) / (performance.now() - started);

  const decoder = new AudioDecoder({ output: (block) => block.close(), error: onError });
  started = performance.now();
  try {
    decoder.configure(meta.decoderConfig);
    chunks.forEach((chunk) => decoder.decode(chunk));
    await decoder.flush();
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
  const decodeSpeed = (seconds * 1000) / (performance.now() - started);

  const mb = await import('mediabunny');
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: kind === 'opus' ? new mb.OggOutputFormat() : new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const track = new mb.EncodedAudioPacketSource(kind);
  output.addAudioTrack(track);
  await output.start();
  for (const [i, chunk] of chunks.entries()) await track.add(mb.EncodedPacket.fromEncodedChunk(chunk), i ? undefined : meta);
  await output.finalize();
  const bytes = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  return { kind, kbps, bytes, realKbps: (bytes * 8) / seconds / 1000, ratio: (left.length * 4) / bytes, encodeSpeed, decodeSpeed, blob: new Blob([target.buffer], { type: kind === 'opus' ? 'audio/ogg' : 'audio/mp4' }), ext: kind === 'opus' ? 'ogg' : 'm4a' };
}
