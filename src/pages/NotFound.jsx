import { Link } from 'react-router-dom';
import useSeo from '../hooks/useSeo';
import useI18n from '../i18n/useI18n';
import { pageMeta } from '../seo/siteMeta';

export default function NotFound() {
  const { locale, t, to } = useI18n();
  useSeo({ locale, ...pageMeta(locale, 'notFound'), noindex: true });

  return (
    <section className="tab-section notfound">
      <p className="notfound-code" aria-hidden="true">
        404
      </p>
      <h1>{t.notFound.heading}</h1>
      <p>{t.notFound.text}</p>

      <Link to={to('/')} className="contact-btn">
        {t.notFound.back}
      </Link>
    </section>
  );
}
