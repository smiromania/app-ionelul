import { useCallback, useEffect, useReducer } from 'react';
import { useLocation } from 'react-router-dom';
import { localeFromPath, localizePath } from './locales';
import { loadLocale, messages } from './messages';

/** The active locale, read from the URL prefix. */
export function useLocale() {
  return localeFromPath(useLocation().pathname);
}

/**
 * Strings for the active locale, plus a helper that prefixes internal links.
 *
 * The page's locale is loaded before hydration (main.jsx) and the language
 * menu loads the next one before switching, so the strings are normally
 * there. If not (Back/Forward into another language), this shows English for
 * that moment and re-renders once the strings arrive. It never
 * suspends: a Suspense fallback would hide the page and, with it, the
 * scroll position and anything typed in.
 */
export default function useI18n() {
  const locale = useLocale();
  const [, rerender] = useReducer((n) => n + 1, 0);
  const loaded = messages[locale];

  useEffect(() => {
    if (!messages[locale]) loadLocale(locale).then(rerender);
  }, [locale]);

  const to = useCallback((path) => localizePath(locale, path), [locale]);
  return { locale, t: loaded ?? messages.en, to };
}
