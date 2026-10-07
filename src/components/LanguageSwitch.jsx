import { Link, useLocation } from 'react-router-dom';
import { LOCALES, LOCALE_INFO, localizePath, stripLocale } from '../i18n/locales';
import useI18n from '../i18n/useI18n';

/** Links to the current page in every locale; the active one is marked. */
export default function LanguageSwitch() {
  const { locale, t } = useI18n();
  const basePath = stripLocale(useLocation().pathname);

  return (
    <div className="lang-switch" role="group" aria-label={t.nav.language}>
      {LOCALES.map((code) => {
        const info = LOCALE_INFO[code];
        const active = code === locale;
        return (
          <Link
            key={code}
            to={localizePath(code, basePath)}
            hrefLang={info.htmlLang}
            lang={info.htmlLang}
            aria-label={info.label}
            aria-current={active ? 'true' : undefined}
            className={active ? 'active' : ''}
          >
            {info.short}
          </Link>
        );
      })}
    </div>
  );
}
