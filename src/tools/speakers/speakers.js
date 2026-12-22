/**
 * Who speaks when. A segmentation model (pyannote) finds up to three voices in
 * each 10-second window, a second one (WeSpeaker) turns each of them into a
 * vector, and close vectors are the same person across the whole recording.
 */
export const RATE = 16000;
export const WINDOW = 10 * RATE;
/** Most people told apart in one recording. */
export const MAX_SPEAKERS = 6;
/** Least average similarity between two voices taken for one person. */
const SAME = 0.5;
/** Voices heard for less than this (s) are too short to stand for a new person. */
const RELIABLE = 1.5;
/** Shorter turns (s) do not cut a subtitle. */
const MIN_TURN = 0.4;
/** How far (s) from a change of speaker a sentence may end to be cut there. */
const NEAR = 1.5;
/** pyannote's classes: nobody, one of three voices, or two of them at once. */
const CLASSES = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];

/** Voices in one window: [{ regions: [[from, to]], alone: [[from, to]] }], in samples. */
export function windowVoices(scores, frames, samples) {
  const step = samples / frames;
  const size = CLASSES.length;
  const voices = [0, 1, 2].map(() => ({ regions: [], alone: [] }));
  const extend = (list, f) => {
    const last = list[list.length - 1];
    if (last?.[1] === f) last[1] = f + 1;
    else list.push([f, f + 1]);
  };
  for (let f = 0; f < frames; f++) {
    let best = 0;
    for (let c = 1; c < size; c++) if (scores[f * size + c] > scores[f * size + best]) best = c;
    for (const v of CLASSES[best]) {
      extend(voices[v].regions, f);
      if (CLASSES[best].length === 1) extend(voices[v].alone, f);
    }
  }
  const toSamples = (list) => list.map(([a, b]) => [Math.round(a * step), Math.round(b * step)]);
  return voices.filter((voice) => voice.regions.length).map(({ regions, alone }) => ({ regions: toSamples(regions), alone: toSamples(alone) }));
}

function unit(vector) {
  const length = Math.hypot(...vector) || 1;
  return Array.from(vector, (x) => x / length);
}
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

/**
 * The person (0, 1, …) behind each voice [{ vector, seconds }], by average
 * linkage. `count` fixes how many people there are; without it they are told
 * apart by similarity.
 */
export function groupVoices(voices, count = 0) {
  const vectors = voices.map((voice) => unit(voice.vector));
  const solid = voices.map((_, i) => i).filter((i) => voices[i].seconds >= RELIABLE);
  let groups = (solid.length >= Math.max(1, count) ? solid : voices.map((_, i) => i)).map((i) => [i]);
  const near = groups.map(([a]) => groups.map(([b]) => dot(vectors[a], vectors[b])));
  const wanted = count || 1;
  while (groups.length > wanted) {
    let best = [-Infinity, 0, 0];
    for (let a = 0; a < groups.length; a++) for (let b = a + 1; b < groups.length; b++) if (near[a][b] > best[0]) best = [near[a][b], a, b];
    const [score, a, b] = best;
    if (!count && score < SAME && groups.length <= MAX_SPEAKERS) break;
    const [m, n] = [groups[a].length, groups[b].length];
    for (let k = 0; k < groups.length; k++) near[a][k] = near[k][a] = (near[a][k] * m + near[b][k] * n) / (m + n);
    groups[a].push(...groups[b]);
    groups.splice(b, 1);
    near.splice(b, 1);
    for (const row of near) row.splice(b, 1);
  }
  const centres = groups.map((group) => unit(vectors[0].map((_, d) => group.reduce((sum, i) => sum + vectors[i][d], 0))));
  const people = new Array(voices.length);
  groups.forEach((group, g) => group.forEach((i) => (people[i] = g)));
  voices.forEach((_, i) => {
    if (people[i] !== undefined) return;
    const scores = centres.map((centre) => dot(centre, vectors[i]));
    people[i] = scores.indexOf(Math.max(...scores));
  });
  return people;
}

/** Turns [{ start, end, speaker }] in seconds, speakers numbered in the order they are first heard. */
export function toTurns(voices, people) {
  const turns = voices
    .flatMap(({ regions, offset }, i) => regions.map(([a, b]) => ({ start: (offset + a) / RATE, end: (offset + b) / RATE, speaker: people[i] })))
    .sort((a, b) => a.start - b.start);
  const order = [...new Set(turns.map((turn) => turn.speaker))];
  const out = [];
  for (const turn of turns) {
    const speaker = order.indexOf(turn.speaker);
    const last = out.findLast((item) => item.speaker === speaker);
    if (last && last === out[out.length - 1] && turn.start - last.end < 0.5) last.end = Math.max(last.end, turn.end);
    else out.push({ ...turn, speaker });
  }
  return out;
}

const overlap = (a, b) => Math.min(a.end, b.end) - Math.max(a.start, b.start);

/** Whoever speaks most between two times, or the closest one when nobody does. */
function speakerAt(span, turns) {
  const heard = new Map();
  for (const turn of turns) if (overlap(span, turn) > 0) heard.set(turn.speaker, (heard.get(turn.speaker) ?? 0) + overlap(span, turn));
  if (heard.size) return [...heard].sort((a, b) => b[1] - a[1])[0][0];
  return turns.reduce((best, turn) => (overlap(span, turn) > overlap(span, best) ? turn : best)).speaker;
}

/**
 * Subtitles with their `speaker`. One that runs over a change of speaker is cut
 * there if a sentence ends near it; Whisper's times are too loose to cut at words.
 */
export function assignSpeakers(segments, turns) {
  if (!turns.length) return segments;
  const long = turns.filter((turn) => turn.end - turn.start >= MIN_TURN);
  return segments.flatMap((segment) => {
    const heard = long.filter((turn) => overlap(segment, turn) >= MIN_TURN);
    const words = segment.text.split(/\s+/).filter(Boolean);
    const weights = words.map((word) => word.length + 1.5);
    const total = weights.reduce((a, b) => a + b, 0);
    // Where each word ends, in seconds.
    let at = segment.start;
    const ends = weights.map((weight) => (at += ((segment.end - segment.start) * weight) / total));
    const sentences = words.map((_, w) => w).filter((w) => w < words.length - 1 && /[.!?…。？！]["”»]?$/.test(words[w]));
    const parts = [];
    let from = 0;
    let start = segment.start;
    for (let i = 1; i < heard.length; i++) {
      if (heard[i].speaker === heard[i - 1].speaker) continue;
      const change = (heard[i - 1].end + heard[i].start) / 2;
      const away = (w) => Math.abs(ends[w] - change);
      const cut = sentences.filter((w) => w >= from && away(w) <= NEAR).sort((x, y) => away(x) - away(y))[0];
      if (cut === undefined || change <= start || change >= segment.end) continue;
      const part = { ...segment, text: words.slice(from, cut + 1).join(' '), start, end: change };
      parts.push({ ...part, speaker: speakerAt(part, turns) });
      from = cut + 1;
      start = change;
    }
    const rest = { ...segment, text: words.slice(from).join(' '), start };
    parts.push({ ...rest, speaker: speakerAt(rest, turns) });
    return parts;
  });
}
