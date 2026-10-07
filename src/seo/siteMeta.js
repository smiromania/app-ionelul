/**
 * Single source of truth for site-wide and per-route metadata.
 *
 * Consumed twice:
 *  - at runtime by `useSeo` (keeps <head> correct during client-side navigation)
 *  - at build time by scripts/prerender.js (writes a static HTML file per route
 *    and locale, plus sitemap.xml)
 *
 * Keep it plain data with no React imports so both consumers can read it.
 */
import { DEFAULT_LOCALE, LOCALES, LOCALE_INFO, localizePath } from '../i18n/locales.js';
import { messages } from '../i18n/messages.js';
import { tools } from '../data/tools.js';

export const SITE_URL = 'https://app.ionelul.com';
export const SITE_NAME = 'app.ionelul.com';
export const MAIN_SITE_URL = 'https://ionelul.com';
export const AUTHOR = 'Ionel Stefan';
export const EMAIL = 'contact@ionelul.com';
export const GITHUB_URL = 'https://github.com/smiromania';

/**
 * Base (unprefixed) path -> key into `messages[locale].meta`. Every entry is
 * rendered once per locale. Tools join automatically once they go live.
 */
export const pages = {
  '/': 'home',
  '/feedback': 'feedback',
  ...Object.fromEntries(tools.filter((tool) => tool.version).map((tool) => [tool.path, tool.id])),
};

/** Title + description for a page in one locale. */
export function pageMeta(locale, key) {
  const t = messages[locale];
  if (t.meta[key]) return t.meta[key];
  // Tool pages reuse their catalogue copy rather than a second set of strings.
  const tool = t.tools[key];
  return { title: `${tool.name} | ${SITE_NAME}`, description: tool.description };
}

export function canonicalUrl(path) {
  return `${SITE_URL}${path}`;
}

/** hreflang alternates for a base path: one per locale, plus x-default. */
export function alternates(basePath) {
  return [
    ...LOCALES.map((locale) => ({
      hreflang: LOCALE_INFO[locale].htmlLang,
      href: canonicalUrl(localizePath(locale, basePath)),
    })),
    { hreflang: 'x-default', href: canonicalUrl(localizePath(DEFAULT_LOCALE, basePath)) },
  ];
}

/** Every (locale, page) pair that gets its own static HTML file. */
export const prerenderedRoutes = LOCALES.flatMap((locale) =>
  Object.entries(pages).map(([basePath, key]) => ({
    locale,
    key,
    basePath,
    path: localizePath(locale, basePath),
  })),
);

/**
 * Per-page structured data. Tool pages declare themselves as a free
 * WebApplication so search results can show them as an app, not an article.
 */
export function pageJsonLd(locale, key) {
  const tool = tools.find((item) => item.id === key);
  if (!tool) return undefined;
  const { name, description } = messages[locale].tools[key];
  const url = canonicalUrl(localizePath(locale, tool.path));
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': `${url}#app`,
    name,
    description,
    url,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires a modern browser with JavaScript enabled',
    softwareVersion: tool.version,
    inLanguage: LOCALE_INFO[locale].htmlLang,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    author: { '@id': `${MAIN_SITE_URL}/#person` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };
}

/**
 * WebSite graph, emitted on every page. The publisher points at the Person
 * entity the main site already declares, so both domains read as one author.
 */
export function siteJsonLd(locale) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: canonicalUrl(localizePath(locale, '/')),
        name: SITE_NAME,
        description: messages[locale].meta.home.description,
        inLanguage: LOCALE_INFO[locale].htmlLang,
        publisher: { '@id': `${MAIN_SITE_URL}/#person` },
      },
      {
        '@type': 'Person',
        '@id': `${MAIN_SITE_URL}/#person`,
        name: AUTHOR,
        url: MAIN_SITE_URL,
      },
    ],
  };
}
