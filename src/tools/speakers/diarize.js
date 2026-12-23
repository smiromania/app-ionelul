import { RATE, WINDOW, groupVoices, toTurns, windowVoices } from './speakers.js';

/** Speaker models (ONNX by onnx-community), 8-bit: pyannote (MIT) and WeSpeaker (CC BY 4.0). */
export const SEGMENTATION = 'onnx-community/pyannote-segmentation-3.0';
export const EMBEDDING = 'onnx-community/wespeaker-voxceleb-resnet34-LM';
/** Download size in MB. */
export const SPEAKERS_MB = 8;
/** Shortest sound (samples) a voice is compared by, and the longest needed. */
const SHORTEST = 0.3 * RATE;
const LONGEST = 6 * RATE;
/** Turns at least this long (samples) are told apart on their own. */
const TURN = 1.2 * RATE;

/** The parts of `regions` inside another one. */
const within = (regions, [from, to]) => regions.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);

/** A region of the window at `offset`, cut at the times (s) where someone else may start to speak. */
function cutAt([from, to], cuts, offset) {
  const inside = cuts.map((time) => Math.round(time * RATE) - offset).filter((at) => at > from && at < to);
  return [from, ...inside, to].slice(1).map((end, i) => [i ? inside[i - 1] : from, end]);
}

function joined(samples, regions) {
  const out = new Float32Array(Math.min(LONGEST, regions.reduce((sum, [a, b]) => sum + b - a, 0)));
  let at = 0;
  for (const [a, b] of regions) {
    if (at >= out.length) break;
    const part = samples.subarray(a, Math.min(b, a + out.length - at));
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * Turns of the people speaking in 16 kHz mono samples. `cuts` are the starts
 * (s) of the phrases said, in order; `count` is how many people there are, 0
 * when not known.
 */
export async function diarize(samples, { segmenter, segmenterProcessor, embedder, embedderProcessor }, { count = 0, cuts = [], onProgress } = {}) {
  const voices = [];
  for (let offset = 0; offset < samples.length; offset += WINDOW) {
    // The last window is filled with silence: the model expects 10 seconds.
    const audio = new Float32Array(WINDOW);
    audio.set(samples.subarray(offset, offset + WINDOW));
    const { logits } = await segmenter(await segmenterProcessor(audio));
    for (const { regions, alone } of windowVoices(logits.data, logits.dims[1], WINDOW)) {
      // Similar voices can be taken for one in a window, so its long turns are compared one by one.
      const pieces = regions.flatMap((region) => cutAt(region, cuts, offset));
      const long = pieces.filter(([a, b]) => b - a >= TURN);
      const short = pieces.filter(([a, b]) => b - a < TURN);
      const groups = long.map((piece) => [[piece], within(alone, piece)]);
      if (short.length) groups.push([short, short.flatMap((piece) => within(alone, piece))]);
      for (const [spoken, clear] of groups) {
        const sound = joined(audio, clear.length ? clear : spoken);
        if (sound.length < SHORTEST) continue;
        const output = await embedder(await embedderProcessor(sound));
        voices.push({ offset, regions: spoken, vector: Array.from(Object.values(output)[0].data), seconds: sound.length / RATE });
      }
    }
    onProgress?.(Math.min(1, (offset + WINDOW) / samples.length));
  }
  return voices.length ? toTurns(voices, groupVoices(voices, count)) : [];
}
