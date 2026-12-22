/**
 * Stands in for AI workers, whose models the offline runs cannot download.
 * `fakes` maps the message a worker answers to the script that replaces it.
 */
export function fakeWorkers(page, fakes) {
  return page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const type = Object.keys(fakes).find((key) => new RegExp(`\\.type[!=]==\`${key}\``).test(body));
    await route.fulfill({ response, body: type ? fakes[type] : body });
  });
}

/** `seconds` of stereo tones (left and right, Hz) as a 16-bit WAV file payload. */
export function stereoWav(seconds, [left, right], { rate = 44100, name = 'song.wav' } = {}) {
  const frames = Math.round(rate * seconds);
  const buffer = Buffer.alloc(44 + frames * 4);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + frames * 4, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * left * i) / rate) * 8000), 44 + i * 4);
    buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * right * i) / rate) * 8000), 46 + i * 4);
  }
  return { name, mimeType: 'audio/wav', buffer };
}

/** The loudest sample of a 16-bit WAV, 0-1. */
export function wavPeak(buffer) {
  let peak = 0;
  for (let i = 44; i + 1 < buffer.length; i += 2) peak = Math.max(peak, Math.abs(buffer.readInt16LE(i)));
  return peak / 32768;
}
