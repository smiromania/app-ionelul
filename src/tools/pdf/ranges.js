/** Page range parsing for Split. Kept dependency-free so the page can import it statically. */

/**
 * Parses "1-3, 5, 8-" into groups of 1-based page numbers, clamped to
 * `total`. Returns null when the text has nothing usable or invalid parts.
 */
export function parseRanges(text, total) {
  const groups = [];
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const match = /^(\d+)?\s*(-)?\s*(\d+)?$/.exec(part);
    // "1 3" without a dash is a typo, not page 1.
    if (!match || (!match[1] && !match[3]) || (match[1] && match[3] && !match[2])) return null;
    const from = match[1] ? Number(match[1]) : 1;
    const to = match[2] ? (match[3] ? Number(match[3]) : total) : from;
    if (from < 1 || to < from || from > total) return null;
    groups.push(Array.from({ length: Math.min(to, total) - from + 1 }, (_, i) => from + i));
  }
  return groups.length ? groups : null;
}

/** Splits pages into consecutive groups of `size`. */
export function chunk(list, size) {
  const groups = [];
  for (let i = 0; i < list.length; i += size) groups.push(list.slice(i, i + size));
  return groups;
}
