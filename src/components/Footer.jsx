import { Link } from 'react-router-dom';
import useI18n from '../i18n/useI18n';
import { GITHUB_URL, MAIN_SITE_URL, REPO_URL } from '../seo/siteMeta';

export default function Footer() {
  const { t, to } = useI18n();

  return (
    <footer className="footer">
      <p>
        &copy; {new Date().getFullYear()} Ionel Stefan &middot;{' '}
        <a href={MAIN_SITE_URL} className="footer-link">
          ionelul.com
        </a>{' '}
        &middot;{' '}
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="footer-link">
          GitHub
        </a>{' '}
        &middot;{' '}
        <Link to={to('/mcp')} className="footer-link">
          {t.footer.mcp}
        </Link>{' '}
        &middot;{' '}
        <Link to={to('/changelog')} className="footer-link">
          {t.footer.changelog}
        </Link>{' '}
        &middot;{' '}
        <Link to={to('/feedback')} className="footer-link">
          {t.footer.feedback}
        </Link>{' '}
        &middot;{' '}
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="footer-link">
          {t.footer.contribute}
        </a>
      </p>
    </footer>
  );
}
