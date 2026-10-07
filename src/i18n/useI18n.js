import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { localeFromPath, localizePath } from './locales';
import { messages } from './messages';

/** The active locale, read from the URL prefix. */
export function useLocale() {
  return localeFromPath(useLocation().pathname);
}

/** Strings for the active locale, plus a helper that prefixes internal links. */
export default function useI18n() {
  const locale = useLocale();
  const to = useCallback((path) => localizePath(locale, path), [locale]);
  return { locale, t: messages[locale], to };
}
