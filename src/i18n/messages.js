/**
 * Every user-facing string, per locale, in ./locales/<code>.js.
 *
 * English is bundled; every other locale is loaded on demand (one chunk per
 * language), so a page only downloads the strings it shows. A translation
 * that lacks a key falls back to English for that key.
 *
 * `messages[locale]` is filled in by loadLocale(): the client loads the page's
 * locale before hydrating (main.jsx) and the next one before switching
 * (LanguageSwitch, useI18n); the prerender loads them all.
 */
import en from './locales/en.js';

const LOADERS = {
  ro: () => import('./locales/ro.js'),
  de: () => import('./locales/de.js'),
  fr: () => import('./locales/fr.js'),
  es: () => import('./locales/es.js'),
  it: () => import('./locales/it.js'),
  pt: () => import('./locales/pt.js'),
  nl: () => import('./locales/nl.js'),
  pl: () => import('./locales/pl.js'),
  hu: () => import('./locales/hu.js'),
  cs: () => import('./locales/cs.js'),
  bg: () => import('./locales/bg.js'),
  uk: () => import('./locales/uk.js'),
  tr: () => import('./locales/tr.js'),
};

export const messages = { en };
const pending = new Map();

const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

/** `over` on top of `base`, recursively; arrays (steps, FAQs) are taken whole. */
function merge(base, over) {
  if (!isObject(base) || !isObject(over)) return over ?? base;
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) out[key] = isObject(value) ? merge(base[key], value) : value;
  return out;
}

/** Resolves to the strings for `locale`, loading them once. The promise is cached (React `use` needs that). */
export function loadLocale(locale) {
  if (!pending.has(locale)) {
    pending.set(
      locale,
      messages[locale]
        ? Promise.resolve(messages[locale])
        : LOADERS[locale]
          ? LOADERS[locale]().then((mod) => (messages[locale] = merge(en, mod.default)))
          : Promise.resolve(en),
    );
  }
  return pending.get(locale);
}

export const loadAllLocales = () => Promise.all(Object.keys(LOADERS).map(loadLocale));
