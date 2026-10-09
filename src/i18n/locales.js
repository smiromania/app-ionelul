/**
 * Locale routing. English lives at the root (/, /feedback), every other locale
 * under its own prefix (/ro/, /de/feedback). Each page links to all of its
 * translations through hreflang, so Google serves the German URL to people
 * searching in German.
 *
 * Plain data with no React imports: scripts/prerender.js reads it under Node.
 */
export const LOCALES = ['en', 'ro', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'hu', 'cs', 'bg', 'uk', 'tr'];
export const DEFAULT_LOCALE = 'en';

/**
 * Per locale: menu label (native name), <html lang> / hreflang, og:locale,
 * the Intl tag for dates and numbers, and the default OCR languages.
 */
export const LOCALE_INFO = {
  en: { label: 'English', short: 'EN', htmlLang: 'en', ogLocale: 'en_US', intl: 'en-GB', ocr: ['eng'] },
  ro: { label: 'Română', short: 'RO', htmlLang: 'ro', ogLocale: 'ro_RO', intl: 'ro-RO', ocr: ['ron', 'eng'] },
  de: { label: 'Deutsch', short: 'DE', htmlLang: 'de', ogLocale: 'de_DE', intl: 'de-DE', ocr: ['deu', 'eng'] },
  fr: { label: 'Français', short: 'FR', htmlLang: 'fr', ogLocale: 'fr_FR', intl: 'fr-FR', ocr: ['fra', 'eng'] },
  es: { label: 'Español', short: 'ES', htmlLang: 'es', ogLocale: 'es_ES', intl: 'es-ES', ocr: ['spa', 'eng'] },
  it: { label: 'Italiano', short: 'IT', htmlLang: 'it', ogLocale: 'it_IT', intl: 'it-IT', ocr: ['ita', 'eng'] },
  pt: { label: 'Português', short: 'PT', htmlLang: 'pt', ogLocale: 'pt_BR', intl: 'pt-BR', ocr: ['por', 'eng'] },
  nl: { label: 'Nederlands', short: 'NL', htmlLang: 'nl', ogLocale: 'nl_NL', intl: 'nl-NL', ocr: ['nld', 'eng'] },
  pl: { label: 'Polski', short: 'PL', htmlLang: 'pl', ogLocale: 'pl_PL', intl: 'pl-PL', ocr: ['pol', 'eng'] },
  hu: { label: 'Magyar', short: 'HU', htmlLang: 'hu', ogLocale: 'hu_HU', intl: 'hu-HU', ocr: ['hun', 'eng'] },
  cs: { label: 'Čeština', short: 'CS', htmlLang: 'cs', ogLocale: 'cs_CZ', intl: 'cs-CZ', ocr: ['ces', 'eng'] },
  bg: { label: 'Български', short: 'BG', htmlLang: 'bg', ogLocale: 'bg_BG', intl: 'bg-BG', ocr: ['bul', 'eng'] },
  uk: { label: 'Українська', short: 'UK', htmlLang: 'uk', ogLocale: 'uk_UA', intl: 'uk-UA', ocr: ['ukr', 'eng'] },
  tr: { label: 'Türkçe', short: 'TR', htmlLang: 'tr', ogLocale: 'tr_TR', intl: 'tr-TR', ocr: ['tur', 'eng'] },
};

/** BCP 47 tag for Intl / toLocaleString in a locale. */
export const intlLocale = (locale) => LOCALE_INFO[locale]?.intl ?? 'en-GB';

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
