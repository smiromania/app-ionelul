import { NavLink } from 'react-router-dom';
import { TbArrowUpRight, TbArrowsMaximize, TbBrandGithub, TbExternalLink } from 'react-icons/tb';
import { craftRepo, craftSrc } from '../data/craftApps';
import useI18n from '../i18n/useI18n';
import { MAIN_SITE_URL } from '../seo/siteMeta';
import LanguageSwitch from './LanguageSwitch';
import ToolIcon from './ToolIcon';

/** `craft`: the Craft app on screen; the bar then slims down and carries the app's own actions. */
export default function Navbar({ craft }) {
  const { t, to } = useI18n();

  return (
    <nav className={craft ? 'navbar navbar--slim' : 'navbar'} aria-label={t.nav.label}>
      <NavLink to={to('/')} className="logo" aria-label={t.nav.logoAria}>
        {craft ? (
          <span className="logo-host">app.ionelul.com</span>
        ) : (
          <>
            <strong>ionel</strong>@stefan:~$ <span className="logo-cmd">ping</span>{' '}
            <span className="logo-host">app.ionelul.com</span>
            <span className="cursor" aria-hidden="true">_</span>
          </>
        )}
      </NavLink>

      {craft && (
        <div className="navbar-app">
          <span className="navbar-app__name">
            <ToolIcon id={craft.id} /> {craft.name} <span className="tool-card__version">v{craft.version}</span>
          </span>
          <button type="button" className="navbar-app__action" title={t.craft.fullscreen} aria-label={t.craft.fullscreen} onClick={() => document.querySelector('.craft-stage')?.requestFullscreen?.()}>
            <TbArrowsMaximize aria-hidden="true" />
          </button>
          <a className="navbar-app__action" href={craftSrc(craft)} target="_blank" rel="noopener" title={t.craft.newTab} aria-label={t.craft.newTab}>
            <TbExternalLink aria-hidden="true" />
          </a>
          <a className="navbar-app__action" href={craftRepo(craft)} target="_blank" rel="noreferrer" title={t.craft.source} aria-label={t.craft.source}>
            <TbBrandGithub aria-hidden="true" />
          </a>
        </div>
      )}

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
