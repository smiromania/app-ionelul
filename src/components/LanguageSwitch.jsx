import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { TbChevronDown } from 'react-icons/tb';
import { FLAGS } from '../i18n/flags';
import { LOCALES, LOCALE_INFO, localizePath, stripLocale } from '../i18n/locales';
import { loadLocale } from '../i18n/messages';
import useI18n from '../i18n/useI18n';

/**
 * Menu of the current page in every locale. They are real links (crawlable,
 * hreflang-marked) but navigate in the app: the page stays mounted, so
 * switching language keeps whatever the user was working on. Strings for a
 * language start loading on hover/focus/touch.
 */
export default function LanguageSwitch() {
  const { locale, t } = useI18n();
  const { pathname, search, hash } = useLocation();
  const basePath = stripLocale(pathname);
  const menu = useRef(null);
  const navigate = useNavigate();

  // Close on outside click and on Escape.
  useEffect(() => {
    const close = (event) => {
      const el = menu.current;
      if (!el?.open) return;
      if (event.type === 'keydown' ? event.key === 'Escape' : !el.contains(event.target)) {
        el.open = false;
        if (event.type === 'keydown') el.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  const current = LOCALE_INFO[locale];

  return (
    <details className="lang-menu" ref={menu}>
      <summary aria-label={`${t.nav.language}: ${current.label}`}>
        <img className="lang-flag" src={FLAGS[locale]} alt="" width="20" height="15" /> {current.short} <TbChevronDown aria-hidden="true" className="lang-menu__chevron" />
      </summary>
      <ul className="lang-menu__list" aria-label={t.nav.language}>
        {LOCALES.map((code) => {
          const info = LOCALE_INFO[code];
          const active = code === locale;
          const preload = () => loadLocale(code);
          const href = `${localizePath(code, basePath)}${search}${hash}`;
          return (
            <li key={code}>
              <Link
                to={href}
                hrefLang={info.htmlLang}
                lang={info.htmlLang}
                aria-current={active ? 'true' : undefined}
                className={active ? 'active' : ''}
                onPointerEnter={preload}
                onFocus={preload}
                onTouchStart={preload}
                onClick={(event) => {
                  // New tab / window: let the browser follow the link.
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  menu.current.open = false;
                  // Switch only once the strings are in memory, so the page
                  // re-renders in the new language in one step.
                  if (!active) preload().then(() => navigate(href));
                }}
              >
                <img className="lang-flag" src={FLAGS[code]} alt="" width="20" height="15" loading="lazy" />{' '}
                <span className="lang-menu__code">{info.short}</span> {info.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
