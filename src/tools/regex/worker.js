/** Runs a user's regex off the main thread, so a catastrophic pattern can be stopped by terminating this worker. */
const MAX_MATCHES = 1000;

self.onmessage = ({ data: { id, pattern, flags, text, replacement } }) => {
  try {
    const regex = new RegExp(pattern, flags);
    const matches = [];
    let truncated = false;
    let found;
    while ((found = regex.exec(text))) {
      if (matches.length >= MAX_MATCHES) {
        truncated = true;
        break;
      }
      matches.push({ index: found.index, text: found[0], groups: found.slice(1), named: found.groups ? { ...found.groups } : null });
      if (!regex.global) break;
      if (found[0] === '') regex.lastIndex += 1;
    }
    const replaced = replacement === null ? null : text.replace(new RegExp(pattern, flags), replacement);
    self.postMessage({ id, matches, truncated, replaced });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
