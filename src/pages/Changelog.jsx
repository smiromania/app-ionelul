import { Link } from 'react-router-dom';
import { TbChevronDown, TbGitCommit } from 'react-icons/tb';
import useSeo from '../hooks/useSeo';
import useI18n from '../i18n/useI18n';
import { LOCALE_INFO } from '../i18n/locales';
import { pageMeta } from '../seo/siteMeta';
import { tools } from '../data/tools';
import changelog from '../data/changelog.json';

const TOOL_PATH = Object.fromEntries(tools.filter((tool) => tool.version).map((tool) => [tool.id, tool.path]));

/** Days shown expanded; older ones open on click. */
const OPEN_DAYS = 2;

export default function Changelog() {
  const { locale, t, to } = useI18n();
  useSeo({ locale, ...pageMeta(locale, 'changelog'), basePath: '/changelog' });
  const s = t.changelog;
  // UTC both ways, so the prerendered date and the hydrated one always agree.
  const format = new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, { dateStyle: 'long', timeZone: 'UTC' });

  // Tools since removed have no page or name left to show.
  const days = changelog
    .map((day) => ({ ...day, changes: day.changes.filter((change) => TOOL_PATH[change.id]) }))
    .filter((day) => day.changes.length);

  return (
    <section className="tab-section">
      <h1>{s.heading}</h1>
      <p className="section-lead">{s.lead}</p>

      {days.length ? (
        <ol className="changelog" aria-label={s.heading}>
          {days.map((day, i) => {
            const added = day.changes.filter((change) => change.type === 'added').length;
            const updated = day.changes.length - added;
            return (
              <li key={day.date} className="changelog__day">
                <details open={i < OPEN_DAYS}>
                  <summary>
                    <TbGitCommit aria-hidden="true" className="changelog__node" />
                    <span className="changelog__head">
                      <time dateTime={day.date}>{format.format(new Date(day.date))}</time>
                      {added > 0 && <span className="changelog__count changelog__count--added">{s.addedCount.replace('{n}', added)}</span>}
                      {updated > 0 && <span className="changelog__count">{s.updatedCount.replace('{n}', updated)}</span>}
                    </span>
                    <TbChevronDown aria-hidden="true" className="changelog__chevron" />
                  </summary>
                  <ul className="changelog__changes">
                    {day.changes.map((change) => (
                      <li key={change.id} className={`changelog__change changelog__change--${change.type}`}>
                        <span className="changelog__tag">{s[change.type]}</span>
                        <Link to={to(TOOL_PATH[change.id])}>{t.tools[change.id].name}</Link>
                        <code className="changelog__version">
                          {change.from ? (
                            <>
                              {change.from} <span aria-label={s.to}>→</span> {change.version}
                            </>
                          ) : (
                            change.version
                          )}
                        </code>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ol>
      ) : (
        <p>{s.empty}</p>
      )}
    </section>
  );
}
