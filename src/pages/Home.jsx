import { useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TbBrandGithub, TbMessageReport, TbSearch } from 'react-icons/tb';
import ToolCard from '../components/ToolCard';
import { CATEGORIES, FEATURED, tools } from '../data/tools';
import useSeo from '../hooks/useSeo';
import useI18n from '../i18n/useI18n';
import { messages } from '../i18n/messages';
import { REPO_URL, pageJsonLd, pageMeta } from '../seo/siteMeta';

/** Lowercase without accents, so "imagine", "Imaginé" and "IMAGINE" match alike (ă, ș, ț, ä, é...). */
const fold = (text) => text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

/** Words each query term must find in a tool's name or description, in the page language and in English. */
function matches(tool, terms, t) {
  const en = messages.en.tools[tool.id];
  const own = t.tools[tool.id];
  const haystack = fold([own?.name, own?.description, en?.name, en?.description, tool.id.replace(/-/g, ' ')].filter(Boolean).join(' '));
  return terms.every((term) => haystack.includes(term));
}

const noop = () => () => {};

/** False while hydrating: the prerendered page knows nothing of the URL's query. */
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

export default function Home() {
  const { locale, t, to } = useI18n();
  useSeo({ locale, ...pageMeta(locale, 'home'), basePath: '/', jsonLd: pageJsonLd(locale, 'home') });

  const [query, setQuery] = useState('');
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const found = terms.length ? tools.filter((tool) => matches(tool, terms, t)) : tools;
  const counts = new Map(CATEGORIES.map((id) => [id, found.filter((tool) => tool.category === id).length]));

  // Kept in the URL so Back from a tool returns to the same filter.
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = useHydrated() ? searchParams.get('category') : null;
  // A search with no match in the chosen category shows its matches everywhere else.
  const active = counts.get(wanted) ? wanted : null;
  const visible = active ? found.filter((tool) => tool.category === active) : found;
  const filtering = terms.length > 0 || active !== null;
  // Hidden while filtering so results don't list the same tool twice.
  const featured = filtering ? [] : FEATURED.map((id) => tools.find((tool) => tool.id === id));

  const choose = (id) =>
    setSearchParams(
      (params) => {
        if (id) params.set('category', id);
        else params.delete('category');
        return params;
      },
      { replace: true },
    );

  return (
    <section className="tab-section tab-section--wide">
      <h1>{t.home.heading}</h1>

      <p className="section-lead">{t.home.lead}</p>
      <p className="section-lead">
        <span className="accent">{t.home.privacy}</span>
      </p>

      <ul className="fact-list">
        {t.home.facts.map((fact) => (
          <li key={fact} className="tech-tag">
            {fact}
          </li>
        ))}
      </ul>

      <h2 className="visually-hidden">{t.home.toolsHeading}</h2>

      <div className="tool-search" role="search">
        <TbSearch aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.home.searchPlaceholder}
          aria-label={t.home.searchLabel}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className="tool-filters" role="group" aria-label={t.home.filterLabel}>
        {[null, ...CATEGORIES].map((id) => {
          const count = id ? counts.get(id) : found.length;
          return (
            <button
              key={id ?? 'all'}
              type="button"
              className={active === id ? 'tool-filter active' : 'tool-filter'}
              aria-pressed={active === id}
              disabled={id !== null && count === 0}
              onClick={() => choose(id)}
            >
              {id ? t.categories[id] : t.home.filterAll} <span className="tool-filter__count">{count}</span>
            </button>
          );
        })}
      </div>
      {filtering && (
        <p className="field-hint" role="status">
          {visible.length ? t.home.resultsCount.replace('{n}', visible.length) : t.home.noResults}
        </p>
      )}

      {featured.length > 0 && (
        <section className="tool-category" aria-labelledby="category-featured">
          <h2 id="category-featured" className="section-heading">
            {t.categories.featured}
          </h2>
          <ul className="tool-grid">
            {featured.map((tool) => (
              <ToolCard key={tool.id} tool={tool} idPrefix="featured" />
            ))}
          </ul>
        </section>
      )}

      {CATEGORIES.map((category) => {
        const items = visible.filter((tool) => tool.category === category);
        if (items.length === 0) return null;
        const headingId = `category-${category}`;
        return (
          <section key={category} className="tool-category" aria-labelledby={headingId}>
            <h2 id={headingId} className="section-heading">
              {t.categories[category]}
            </h2>
            <ul className="tool-grid">
              {items.map((tool) => (
                <ToolCard key={tool.id} tool={tool} />
              ))}
            </ul>
          </section>
        );
      })}

      <aside className="callout" aria-labelledby="feedback-callout">
        <div>
          <h2 id="feedback-callout" className="callout__title">
            {t.home.feedbackHeading}
          </h2>
          <p>{t.home.feedbackText}</p>
        </div>
        <div className="callout__actions">
          <Link to={to('/feedback')} className="contact-btn">
            <TbMessageReport aria-hidden="true" /> {t.home.feedbackCta}
          </Link>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="project-link-btn">
            <TbBrandGithub aria-hidden="true" /> {t.home.contributeCta}
          </a>
        </div>
      </aside>
    </section>
  );
}
