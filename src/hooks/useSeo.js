import { useEffect } from 'react';
import { LOCALE_INFO, localizePath } from '../i18n/locales';
import { alternates, canonicalUrl, siteJsonLd } from '../seo/siteMeta';

/** Finds a head tag by selector, creating it if the document has none yet. */
function upsertTag(selector, create) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

function setMeta(attr, name, content) {
  const el = upsertTag(`meta[${attr}="${name}"]`, () => {
    const meta = document.createElement('meta');
    meta.setAttribute(attr, name);
    return meta;
  });
  el.setAttribute('content', content);
}

/**
 * Keeps <head> in step with the current route and locale.
 *
 * The build writes a static HTML file per route and locale (see
 * scripts/prerender.js), so a crawler that never runs JS already sees the right
 * tags. This hook covers client-side navigation, including switching language,
 * where the document is never re-fetched.
 *
 * @param {object}  meta
 * @param {string}  meta.locale
 * @param {string}  meta.title
 * @param {string}  meta.description
 * @param {string}  [meta.basePath] Unprefixed path; omitted for the 404.
 * @param {boolean} [meta.noindex]
 * @param {object}  [meta.jsonLd]   Route-specific structured data.
 */
export default function useSeo({ locale, title, description, basePath, noindex = false, jsonLd }) {
  useEffect(() => {
    const info = LOCALE_INFO[locale];
    const canonical = basePath ? canonicalUrl(localizePath(locale, basePath)) : null;

    document.documentElement.lang = info.htmlLang;
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:locale', info.ogLocale);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);

    document.head
      .querySelectorAll('link[rel="alternate"][hreflang]')
      .forEach((link) => link.remove());
    document.head.querySelector('link[rel="canonical"]')?.remove();
    document.head.querySelector('meta[name="robots"]')?.remove();

    // Matches scripts/prerender.js: a noindexed page carries no canonical or
    // alternates, so hydration must not add them back.
    if (noindex || !canonical) {
      setMeta('name', 'robots', 'noindex, follow');
    } else {
      setMeta('property', 'og:url', canonical);
      const link = document.createElement('link');
      link.rel = 'canonical';
      link.href = canonical;
      document.head.appendChild(link);
      for (const { hreflang, href } of alternates(basePath)) {
        const alt = document.createElement('link');
        alt.rel = 'alternate';
        alt.hreflang = hreflang;
        alt.href = href;
        document.head.appendChild(alt);
      }
    }

    upsertTag('script[data-site-jsonld]', () => {
      const el = document.createElement('script');
      el.type = 'application/ld+json';
      el.dataset.siteJsonld = '';
      return el;
    }).textContent = JSON.stringify(siteJsonLd(locale));
  }, [locale, title, description, basePath, noindex]);

  const jsonLdText = jsonLd ? JSON.stringify(jsonLd) : '';
  useEffect(() => {
    if (!jsonLdText) {
      document.head.querySelector('script[data-route-jsonld]')?.remove();
      return undefined;
    }
    // Reuses the tag scripts/prerender.js baked into the static HTML.
    const script = upsertTag('script[data-route-jsonld]', () => {
      const el = document.createElement('script');
      el.type = 'application/ld+json';
      el.dataset.routeJsonld = '';
      return el;
    });
    script.textContent = jsonLdText;
    return () => script.remove();
  }, [jsonLdText]);
}
