/** Helpers for the browser's speech synthesis. */

/** Splits text into pieces short enough that Chrome doesn't cut the speech off (it stops long utterances). */
export function chunkText(text, max = 200) {
  const pieces = [];
  for (const paragraph of text.split(/\n+/)) {
    const sentences = paragraph.match(/[^.!?…]+[.!?…]*\s*/g) ?? [];
    let current = '';
    for (const sentence of sentences) {
      if ((current + sentence).length <= max) {
        current += sentence;
        continue;
      }
      if (current.trim()) pieces.push(current.trim());
      current = '';
      // A very long sentence is cut at word boundaries.
      let rest = sentence;
      while (rest.length > max) {
        const cut = rest.lastIndexOf(' ', max);
        const at = cut > 40 ? cut : max;
        pieces.push(rest.slice(0, at).trim());
        rest = rest.slice(at);
      }
      current = rest;
    }
    if (current.trim()) pieces.push(current.trim());
  }
  return pieces.filter(Boolean);
}

/** Voices for `lang` first (e.g. "ro"), then the rest, each group sorted by name. */
export function sortVoices(voices, lang) {
  const base = lang.toLowerCase().split('-')[0];
  const rank = (voice) => (voice.lang.toLowerCase().split(/[-_]/)[0] === base ? 0 : 1);
  return [...voices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
