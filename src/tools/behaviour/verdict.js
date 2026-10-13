/** Decision rules of the thesis, kept apart from the models so the page can import them up front. */
export const SEQ_LEN = 5;
export const FRAME_SKIP = 2;

/** The verdict of app_temporal.py, for a given threshold. */
export function summarize({ fps, points }, threshold) {
  if (!points.length) return null;
  const probs = points.map((p) => p.prob);
  const totalSec = points[points.length - 1].sec || 1;
  const mean = probs.reduce((sum, p) => sum + p, 0) / probs.length;
  const max = Math.max(...probs);
  const flagged = probs.filter((p) => p >= threshold).length;
  // Each flagged window counts for half its span, as the windows overlap.
  const atypicalSec = (flagged * (SEQ_LEN * FRAME_SKIP)) / fps / 2;
  const pctAtypical = (atypicalSec / totalSec) * 100;
  const spikePct = (probs.filter((p) => p > 0.75).length / probs.length) * 100;
  const atypical = mean > threshold || pctAtypical > 20 || (spikePct > 15 && pctAtypical > 10);
  return { atypical, mean, max, pctAtypical, spikePct, atypicalSec, totalSec, count: probs.length };
}

/** Live smoothing from live_feed.py: an exponential average and a status that only flips past a margin. */
export const EMA_ALPHA = 0.3;
export const HYSTERESIS = 0.1;
const clamp = (value) => Math.min(0.95, Math.max(0.05, value));

export function nextStatus(status, ema, threshold) {
  const current = status === 'attentive' || status === 'inattentive' ? status : 'attentive';
  if (current === 'attentive' && ema >= clamp(threshold + HYSTERESIS)) return 'inattentive';
  if (current === 'inattentive' && ema <= clamp(threshold - HYSTERESIS)) return 'attentive';
  return current;
}
