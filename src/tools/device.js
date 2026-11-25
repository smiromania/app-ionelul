/**
 * iPhones and iPads, and phones that report 4 GB or less. WebKit closes a
 * tab using about 1-1.5 GB without an error (the page just reloads), so the
 * largest AI models are swapped for smaller ones or turned off there.
 * iPads ask for desktop pages and say "Macintosh", but have a touch screen.
 */
export function isLowMemoryDevice() {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios || (navigator.deviceMemory ?? 8) <= 4;
}

/**
 * How many AI workers to run side by side, and the threads each may use.
 * With cross-origin isolation ONNX Runtime already spreads one model over
 * several cores, and more workers only compete for them (measured: no gain).
 * Without it (Safari, which has no COEP credentialless) each worker gets one
 * core, so desktops run up to four. Phones and small devices keep one.
 */
export function parallelism() {
  if (typeof navigator === 'undefined' || isLowMemoryDevice() || globalThis.crossOriginIsolated) return { workers: 1, threads: undefined };
  const cores = navigator.hardwareConcurrency || 4;
  return { workers: Math.max(1, Math.min(4, Math.floor(cores / 2) - 1)), threads: 1 };
}
