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
