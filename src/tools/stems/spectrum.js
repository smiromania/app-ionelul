/**
 * The spectrogram HTDemucs takes and gives, as in facebookresearch/demucs
 * (`_spec` / `_ispec`): 4096-point STFT, hop 1024, periodic Hann window,
 * normalised. One real FFT does two real channels at once.
 */
export const SEGMENT = 343980; // 7.8 s at 44.1 kHz
export const BINS = 2048;
export const FRAMES = 336;
const N = 4096;
const HOP = 1024;
const PAD = (HOP / 2) * 3;
const SCALE = 1 / Math.sqrt(N);

const HANN = Float32Array.from({ length: N }, (_, i) => 0.5 * (1 - Math.cos((2 * Math.PI * i) / N)));
const COS = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const SIN = Float32Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
const REVERSED = Uint16Array.from({ length: N }, (_, i) => {
  let out = 0;
  for (let b = 0; b < 12; b++) out |= ((i >> b) & 1) << (11 - b);
  return out;
});

/** In-place complex FFT of N points; `sign` -1 forward, 1 inverse (unscaled). */
export function fft(re, im, sign) {
  for (let i = 0; i < N; i++) {
    const j = REVERSED[i];
    if (j > i) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let size = 2; size <= N; size *= 2) {
    const half = size / 2;
    const step = N / size;
    for (let j = 0; j < half; j++) {
      const wr = COS[j * step];
      const wi = sign * SIN[j * step];
      for (let a = j; a < N; a += size) {
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

/** Index into a segment for a position reflected at its edges. */
function reflect(i, length) {
  if (i < 0) i = -i;
  if (i >= length) i = 2 * (length - 1) - i;
  return Math.min(length - 1, Math.max(0, i));
}

/** [left real, left imag, right real, right imag] × BINS × FRAMES. */
export function analyse(left, right) {
  const out = new Float32Array(4 * BINS * FRAMES);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const plane = BINS * FRAMES;
  for (let f = 0; f < FRAMES; f++) {
    // Frame f + 2 of the padded, centred signal.
    const start = f * HOP + 2 * HOP - N / 2 - PAD;
    for (let i = 0; i < N; i++) {
      const at = reflect(start + i, SEGMENT);
      re[i] = left[at] * HANN[i];
      im[i] = right[at] * HANN[i];
    }
    fft(re, im, -1);
    for (let b = 0; b < BINS; b++) {
      const m = (N - b) % N;
      const o = b * FRAMES + f;
      out[o] = ((re[b] + re[m]) / 2) * SCALE;
      out[plane + o] = ((im[b] - im[m]) / 2) * SCALE;
      out[2 * plane + o] = ((im[b] + im[m]) / 2) * SCALE;
      out[3 * plane + o] = ((re[m] - re[b]) / 2) * SCALE;
    }
  }
  return out;
}

/** One stem's four planes (from `offset` in `spec`) back to audio, added to `left` and `right`. */
export function synthesise(spec, offset, left, right) {
  const plane = BINS * FRAMES;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const outL = new Float32Array(SEGMENT);
  const outR = new Float32Array(SEGMENT);
  const weight = new Float32Array(SEGMENT);
  // The two frames cut off on each side count as silence, so their window still weighs in.
  for (let f = -2; f < FRAMES + 2; f++) {
    const start = f * HOP + 2 * HOP - N / 2 - PAD;
    const from = Math.max(0, -start);
    const to = Math.min(N, SEGMENT - start);
    for (let i = from; i < to; i++) weight[start + i] += HANN[i] * HANN[i];
    if (f < 0 || f >= FRAMES) continue;
    re[N / 2] = 0;
    im[N / 2] = 0;
    for (let b = 0; b < BINS; b++) {
      const o = offset + b * FRAMES + f;
      const lr = spec[o];
      const li = b ? spec[plane + o] : 0;
      const rr = spec[2 * plane + o];
      const ri = b ? spec[3 * plane + o] : 0;
      re[b] = lr - ri;
      im[b] = li + rr;
      if (b) {
        re[N - b] = lr + ri;
        im[N - b] = rr - li;
      }
    }
    fft(re, im, 1);
    for (let i = from; i < to; i++) {
      outL[start + i] += re[i] * HANN[i] * SCALE;
      outR[start + i] += im[i] * HANN[i] * SCALE;
    }
  }
  for (let i = 0; i < SEGMENT; i++) {
    if (weight[i] < 1e-8) continue;
    left[i] += outL[i] / weight[i];
    right[i] += outR[i] / weight[i];
  }
}
