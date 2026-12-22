/**
 * Splits a song into stems with HTDemucs, shared by the browser worker and the
 * MCP server. The song goes through in 7.8 s segments with a quarter overlap,
 * cross-faded; the model answers with a waveform and a spectrogram per stem,
 * which add up to the stem.
 */
import { STEMS } from './model';
import { BINS, FRAMES, SEGMENT, analyse, synthesise } from './spectrum';

const STRIDE = Math.floor(SEGMENT * 0.75);

/** One segment through the model: [left, right] per stem, in STEMS order. */
export async function runSegment({ ort, model }, left, right) {
  const mix = new Float32Array(2 * SEGMENT);
  mix.set(left);
  mix.set(right, SEGMENT);
  const [mixName, specName] = model.inputNames;
  const output = await model.run({
    [mixName]: new ort.Tensor('float32', mix, [1, 2, SEGMENT]),
    [specName]: new ort.Tensor('float32', analyse(left, right), [1, 4, BINS, FRAMES]),
  });
  const tensors = Object.values(output);
  const wave = tensors.find((tensor) => tensor.dims.length === 4).data;
  const spec = tensors.find((tensor) => tensor.dims.length === 5).data;
  if (Number.isNaN(wave[0]) || Number.isNaN(spec[0])) throw new Error('The model gave no numbers');
  return STEMS.map((_, s) => {
    const l = wave.slice(s * 2 * SEGMENT, (s * 2 + 1) * SEGMENT);
    const r = wave.slice((s * 2 + 1) * SEGMENT, (s * 2 + 2) * SEGMENT);
    synthesise(spec, s * 4 * BINS * FRAMES, l, r);
    return [l, r];
  });
}

/**
 * [{ left, right }] in STEMS order from 44.1 kHz stereo.
 * `run(left, right)` answers one segment, as runSegment does.
 */
export async function separate(left, right, run, onProgress = () => {}) {
  const length = left.length;
  const stems = STEMS.map(() => ({ left: new Float32Array(length), right: new Float32Array(length) }));
  const weights = new Float32Array(length);
  const total = Math.max(1, Math.ceil((length - SEGMENT) / STRIDE) + 1);
  onProgress(0, total);
  for (let n = 0; n < total; n++) {
    const start = n * STRIDE;
    const size = Math.min(SEGMENT, length - start);
    const l = new Float32Array(SEGMENT);
    const r = new Float32Array(SEGMENT);
    l.set(left.subarray(start, start + size));
    r.set(right.subarray(start, start + size));
    const parts = await run(l, r);
    for (let i = 0; i < size; i++) {
      const weight = Math.min(1, (i + 1) / (STRIDE / 2), (size - i) / (STRIDE / 2));
      weights[start + i] += weight;
      for (let s = 0; s < stems.length; s++) {
        stems[s].left[start + i] += parts[s][0][i] * weight;
        stems[s].right[start + i] += parts[s][1][i] * weight;
      }
    }
    onProgress(n + 1, total);
  }
  for (const stem of stems)
    for (let i = 0; i < length; i++) {
      stem.left[i] /= weights[i];
      stem.right[i] /= weights[i];
    }
  return stems;
}
