import { Link } from 'react-router-dom';
import { TbMessageReport } from 'react-icons/tb';
import ToolCard from '../components/ToolCard';
import { CATEGORIES, tools } from '../data/tools';
import useSeo from '../hooks/useSeo';
import useI18n from '../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../seo/siteMeta';

export default function Home() {
  const { locale, t, to } = useI18n();
  useSeo({ locale, ...pageMeta(locale, 'home'), basePath: '/', jsonLd: pageJsonLd(locale, 'home') });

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

      {CATEGORIES.map((category) => {
        const items = tools.filter((tool) => tool.category === category);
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
        <Link to={to('/feedback')} className="contact-btn">
          <TbMessageReport aria-hidden="true" /> {t.home.feedbackCta}
        </Link>
      </aside>
    </section>
  );
}
