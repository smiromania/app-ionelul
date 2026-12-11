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
import { craftCopy } from '../data/craftApps.js';
import { tools } from '../data/tools.js';

export const SITE_URL = 'https://app.ionelul.com';
export const SITE_NAME = 'app.ionelul.com';
export const MAIN_SITE_URL = 'https://ionelul.com';
export const AUTHOR = 'Ionel Stefan';
export const EMAIL = 'contact@ionelul.com';
export const GITHUB_URL = 'https://github.com/smiromania';
export const REPO_URL = 'https://github.com/smiromania/app-ionelul';

/**
 * Base (unprefixed) path -> key into `messages[locale].meta`. Every entry is
 * rendered once per locale. Tools join automatically once they go live.
 */
export const pages = {
  '/': 'home',
  '/feedback': 'feedback',
  '/mcp': 'mcp',
  '/changelog': 'changelog',
  ...Object.fromEntries(tools.filter((tool) => tool.version).map((tool) => [tool.path, tool.id])),
};

const liveTools = tools.filter((tool) => tool.version);

/**
 * Title + description for a page in one locale. The home page and tools use
 * the search-focused copy in `messages.seo` (phrased like what people type
 * into Google, ~60-char titles, ~155-char descriptions); the brand is left out
 * of tool titles because Google shows the site name above every result.
 */
export function pageMeta(locale, key) {
  const t = messages[locale];
  if (key === 'home') {
    const { title, description } = t.seo.home;
    return { title, description: description.replace('{n}', liveTools.length) };
  }
  if (t.seo.tools[key]) return t.seo.tools[key];
  if (t.meta[key]) return t.meta[key];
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

export const OG_IMAGE = 'https://ionelul.com/og-image.png';

/** schema.org application category per catalogue category. */
const APP_CATEGORY = {
  image: 'MultimediaApplication',
  document: 'BusinessApplication',
  legal: 'BusinessApplication',
  text: 'UtilitiesApplication',
  audio: 'MultimediaApplication',
  utility: 'UtilitiesApplication',
  design: 'DesignApplication',
  motion: 'MultimediaApplication',
  office: 'BusinessApplication',
  studio: 'MultimediaApplication',
  cad: 'DesignApplication',
};
const DESIGN_TOOLS = ['color-converter', 'contrast-checker', 'color-palette'];
const SECURITY_TOOLS = ['password-generator', 'file-checksum'];

/**
 * Per-page structured data:
 *  - tools: a free WebApplication, its FAQ (the questions shown on the page)
 *    and a breadcrumb back to the home page;
 *  - home: the list of every tool.
 */
export function pageJsonLd(locale, key) {
  const t = messages[locale];
  const homeUrl = canonicalUrl(localizePath(locale, '/'));

  if (key === 'home') {
    const { title, description } = pageMeta(locale, 'home');
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          '@id': `${homeUrl}#page`,
          url: homeUrl,
          name: title,
          description,
          inLanguage: LOCALE_INFO[locale].htmlLang,
          isPartOf: { '@id': `${SITE_URL}/#website` },
          mainEntity: { '@id': `${homeUrl}#tools` },
        },
        {
          '@type': 'ItemList',
          '@id': `${homeUrl}#tools`,
          numberOfItems: liveTools.length,
          itemListElement: liveTools.map((tool, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: canonicalUrl(localizePath(locale, tool.path)),
            name: t.tools[tool.id].name,
          })),
        },
      ],
    };
  }

  const tool = liveTools.find((item) => item.id === key);
  if (!tool) return undefined;
  const { name } = t.tools[key];
  const { description } = pageMeta(locale, key);
  const copy = tool.craft ? craftCopy(t, key) : (t[tool.copy] ?? {});
  const url = canonicalUrl(localizePath(locale, tool.path));
  const graph = [
    {
      '@type': 'WebApplication',
      '@id': `${url}#app`,
      name,
      description,
      url,
      image: OG_IMAGE,
      applicationCategory: DESIGN_TOOLS.includes(key)
        ? 'DesignApplication'
        : SECURITY_TOOLS.includes(key)
          ? 'SecurityApplication'
          : APP_CATEGORY[tool.category],
      operatingSystem: 'Any',
      browserRequirements: 'Requires a modern browser with JavaScript enabled',
      softwareVersion: tool.version,
      inLanguage: LOCALE_INFO[locale].htmlLang,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
      ...(copy.how ? { featureList: copy.how.map((step) => `${step.title}: ${step.text}`) } : {}),
      author: { '@id': `${MAIN_SITE_URL}/#person` },
      isPartOf: { '@id': `${SITE_URL}/#website` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: t.seo.breadcrumbHome, item: homeUrl },
        { '@type': 'ListItem', position: 2, name, item: url },
      ],
    },
  ];
  if (copy.faq?.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      inLanguage: LOCALE_INFO[locale].htmlLang,
      mainEntity: copy.faq.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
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
        description: pageMeta(locale, 'home').description,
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
