/** Subtitle and transcript formats from Whisper's timestamped chunks. */

function stamp(seconds, separator) {
  const ms = Math.max(0, Math.round((seconds ?? 0) * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}${separator}${pad(ms % 1000, 3)}`;
}

/** "1:05" or "1:02:05", for display. */
export function clock(seconds) {
  const t = Math.max(0, Math.floor(seconds ?? 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Fills missing end times (the last chunk can lack one) from the next start or the duration. */
export function normalizeChunks(chunks, duration) {
  return chunks
    .map((chunk, i) => {
      const [start, end] = chunk.timestamp;
      const next = chunks[i + 1]?.timestamp?.[0];
      return { text: chunk.text.trim(), start: start ?? 0, end: end ?? next ?? duration ?? start + 2 };
    })
    .filter((c) => c.text);
}

export const toSrt = (chunks) =>
  chunks.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`).join('\n');

export const toVtt = (chunks) => `WEBVTT\n\n${chunks.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.text}\n`).join('\n')}`;

export const toTimestamped = (chunks) => chunks.map((c) => `[${clock(c.start)}] ${c.text}`).join('\n');

/** Plain text, with a paragraph break at pauses of 2 s or more. */
export function toText(chunks) {
  let out = '';
  chunks.forEach((c, i) => {
    if (i > 0) out += c.start - chunks[i - 1].end >= 2 ? '\n\n' : ' ';
    out += c.text;
  });
  return out;
}
