/**
 * Static site generation for the client-rendered SPA.
 *
 * For every route in every locale this renders the real React tree to HTML in
 * Node and writes it into a copy of dist/index.html, with that page's <html
 * lang>, title, description, canonical URL, hreflang alternates and Open Graph
 * tags. It then writes sitemap.xml listing each URL with its translations.
 *
 * Output layout (served as Cloudflare Workers static assets, see wrangler.jsonc):
 *   /              -> dist/index.html
 *   /feedback      -> dist/feedback.html
 *   /ro/           -> dist/ro/index.html
 *   /ro/feedback   -> dist/ro/feedback.html
 *   unknown /ro/*  -> dist/ro/404.html  } nearest 404.html, real 404 status
 *   anything else  -> dist/404.html     } (not_found_handling: 404-page)
 *
 * ADDING A PAGE: add it to `pages` in src/seo/siteMeta.js (tools join it
 * automatically when `live: true`) and give it a component in App.jsx.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_LOCALE, LOCALES, LOCALE_INFO, localizePath } from '../src/i18n/locales.js';
import { loadAllLocales } from '../src/i18n/messages.js';
import {
  alternates,
  canonicalUrl,
  pageJsonLd,
  pageMeta,
  pages,
  prerenderedRoutes,
  siteJsonLd,
} from '../src/seo/siteMeta.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SSR_ENTRY = join(ROOT, '.ssr', 'entry-server.js');

const escapeHtml = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Replaces a pattern that must exist in the template, or fails the build. */
function mustReplace(html, pattern, replacement, what) {
  if (!pattern.test(html)) throw new Error(`prerender: no ${what} in dist/index.html`);
  return html.replace(pattern, replacement);
}

function setMeta(html, attr, key, value) {
  const pattern = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`, 'i');
  return mustReplace(html, pattern, `$1${escapeHtml(value)}$2`, `<meta ${attr}="${key}">`);
}

function buildPage(template, { locale, basePath, meta, markup, jsonLd }) {
  const info = LOCALE_INFO[locale];
  const indexable = Boolean(basePath);

  let html = mustReplace(template, /<html lang="[^"]*">/i, `<html lang="${info.htmlLang}">`, '<html lang>');
  html = mustReplace(html, /<title>[^<]*<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`, '<title>');
  html = setMeta(html, 'name', 'description', meta.description);
  html = setMeta(html, 'property', 'og:title', meta.title);
  html = setMeta(html, 'property', 'og:description', meta.description);
  html = setMeta(html, 'property', 'og:locale', info.ogLocale);
  html = setMeta(html, 'name', 'twitter:title', meta.title);
  html = setMeta(html, 'name', 'twitter:description', meta.description);

  const canonicalPattern = /<link rel="canonical"[^>]*>/i;
  if (indexable) {
    const canonical = canonicalUrl(localizePath(locale, basePath));
    html = setMeta(html, 'property', 'og:url', canonical);
    const links = [
      `<link rel="canonical" href="${canonical}" />`,
      ...alternates(basePath).map(
        ({ hreflang, href }) => `<link rel="alternate" hreflang="${hreflang}" href="${href}" />`,
      ),
      ...LOCALES.filter((other) => other !== locale).map(
        (other) => `<meta property="og:locale:alternate" content="${LOCALE_INFO[other].ogLocale}" />`,
      ),
    ];
    html = mustReplace(html, canonicalPattern, links.join('\n  '), 'canonical link');
  } else {
    // Search engines must not index a 404, whatever URL it was served for.
    html = mustReplace(html, canonicalPattern, '<meta name="robots" content="noindex, follow" />', 'canonical link');
  }

  html = mustReplace(
    html,
    /(<script type="application\/ld\+json" data-site-jsonld>)[\s\S]*?(<\/script>)/i,
    `$1${JSON.stringify(siteJsonLd(locale))}$2`,
    'site JSON-LD',
  );
  html = mustReplace(
    html,
    /<script type="application\/ld\+json" data-route-jsonld><\/script>/i,
    jsonLd ? `<script type="application/ld+json" data-route-jsonld>${JSON.stringify(jsonLd)}</script>` : '',
    'route JSON-LD placeholder',
  );
  html = mustReplace(
    html,
    /<div id="root">[\s\S]*?<\/div>/i,
    `<div id="root" data-prerendered="true">${markup}</div>`,
    '<div id="root">',
  );
  return html;
}

/**
 * '/ro/' -> ro/index.html, '/feedback' -> feedback.html. Cloudflare serves
 * each file at exactly that URL (no trailing-slash redirect), so the served
 * URL always equals the canonical one.
 */
async function writeRoute(path, html) {
  const rel = path.replace(/^\//, '');
  const file = path.endsWith('/') ? join(DIST, rel, 'index.html') : join(DIST, `${rel}.html`);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

function buildSitemap() {
  // Every page is rebuilt on each deploy, so the build date is when it last changed.
  const lastmod = new Date().toISOString().slice(0, 10);
  const urls = Object.keys(pages).flatMap((basePath) =>
    LOCALES.map((locale) => {
      const links = alternates(basePath)
        .map(
          ({ hreflang, href }) =>
            `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}" />`,
        )
        .join('\n');
      return `  <url>\n    <loc>${canonicalUrl(localizePath(locale, basePath))}</loc>\n    <lastmod>${lastmod}</lastmod>\n${links}\n  </url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
}

async function run() {
  await loadAllLocales();
  const template = await readFile(join(DIST, 'index.html'), 'utf8');
  const { render } = await import(SSR_ENTRY);

  for (const { locale, key, basePath, path } of prerenderedRoutes) {
    const markup = await render(path);
    const meta = pageMeta(locale, key);
    const jsonLd = pageJsonLd(locale, key);
    await writeRoute(path, buildPage(template, { locale, basePath, meta, markup, jsonLd }));
    console.log(`prerendered ${path}`);
  }

  for (const locale of LOCALES) {
    const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
    const markup = await render(`${prefix}/__not-found__`);
    const file = join(DIST, prefix.replace(/^\//, ''), '404.html');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, buildPage(template, { locale, meta: pageMeta(locale, 'notFound'), markup }));
    console.log(`prerendered ${prefix}/404.html`);
  }

  await writeFile(join(DIST, 'sitemap.xml'), buildSitemap());
  console.log('wrote sitemap.xml');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
