/**
 * Locale routing. English lives at the root (/, /feedback), every other locale
 * under its own prefix (/ro/, /ro/feedback). Each page links to all of its
 * translations through hreflang, so Google serves the Romanian URL to people
 * searching in Romanian.
 *
 * Plain data with no React imports: scripts/prerender.js reads it under Node.
 */
export const LOCALES = ['en', 'ro'];
export const DEFAULT_LOCALE = 'en';

/** Values for <html lang>, hreflang and og:locale. */
export const LOCALE_INFO = {
  en: { label: 'English', short: 'EN', htmlLang: 'en', ogLocale: 'en_US' },
  ro: { label: 'Română', short: 'RO', htmlLang: 'ro', ogLocale: 'ro_RO' },
};

/** '/ro/feedback' -> 'ro', '/feedback' -> 'en'. */
export function localeFromPath(pathname) {
  const first = pathname.split('/')[1];
  return LOCALES.includes(first) && first !== DEFAULT_LOCALE ? first : DEFAULT_LOCALE;
}

/** '/ro/feedback' -> '/feedback': the path with any locale prefix removed. */
export function stripLocale(pathname) {
  const locale = localeFromPath(pathname);
  if (locale === DEFAULT_LOCALE) return pathname;
  const rest = pathname.slice(locale.length + 1);
  return rest === '' || rest === '/' ? '/' : rest;
}

/** ('ro', '/feedback') -> '/ro/feedback'; ('ro', '/') -> '/ro/'. */
export function localizePath(locale, path) {
  if (locale === DEFAULT_LOCALE) return path;
  return path === '/' ? `/${locale}/` : `/${locale}${path}`;
}
