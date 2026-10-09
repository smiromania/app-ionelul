import { NavLink } from 'react-router-dom';
import { TbArrowUpRight } from 'react-icons/tb';
import useI18n from '../i18n/useI18n';
import { MAIN_SITE_URL } from '../seo/siteMeta';
import LanguageSwitch from './LanguageSwitch';

export default function Navbar() {
  const { t, to } = useI18n();

  return (
    <nav className="navbar" aria-label={t.nav.label}>
      <NavLink to={to('/')} className="logo" aria-label={t.nav.logoAria}>
        <strong>ionel</strong>@stefan:~$ <span className="logo-cmd">ping</span>{' '}
        <span className="logo-host">app.ionelul.com</span>
        <span className="cursor" aria-hidden="true">_</span>
      </NavLink>

      <div className="nav-links">
        <NavLink to={to('/')} end className={({ isActive }) => (isActive ? 'active' : '')}>
          {t.nav.home}
        </NavLink>
        <NavLink to={to('/mcp')} className={({ isActive }) => (isActive ? 'active' : '')}>
          {t.nav.mcp}
        </NavLink>
        <NavLink to={to('/feedback')} className={({ isActive }) => (isActive ? 'active' : '')}>
          {t.nav.feedback}
        </NavLink>
        <a href={MAIN_SITE_URL} aria-label={t.nav.mainSiteAria}>
          {t.nav.mainSite} <TbArrowUpRight aria-hidden="true" className="nav-ext" />
        </a>
        <LanguageSwitch />
      </div>
    </nav>
  );
}
