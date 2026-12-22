import { useSyncExternalStore } from 'react';
import { TbExternalLink } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';

const TOOL = tools.find((tool) => tool.id === 'car-diagnostics');
/** Bord has its own site: it can't be framed, and the adapter permissions belong to that origin. */
const BORD_URL = 'https://obd.ionelul.com';
const subscribe = () => () => {};
const has = (api) => () => api in navigator;
const unknown = () => null;

export default function CarDiagnostics() {
  const { locale, t } = useI18n();
  const s = t.obd;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });
  // The prerendered page doesn't know the browser: the answers appear after hydration.
  const bluetooth = useSyncExternalStore(subscribe, has('bluetooth'), unknown);
  const serial = useSyncExternalStore(subscribe, has('serial'), unknown);
  const answer = (works) => (works === null ? '…' : works ? s.yes : s.no);
  const url = locale === 'ro' ? `${BORD_URL}/` : `${BORD_URL}/en`;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <img className="obd-shot" src="/images/bord.webp" width="1920" height="1080" alt={s.shot} />
        </div>
        <aside className="bgr-panel">
          <a className="project-link-btn contact-btn" href={url} target="_blank" rel="noreferrer">
            <TbExternalLink aria-hidden="true" /> {s.open}
          </a>
          <p className="field-hint">{s.hint}</p>
          <h2 className="panel-group__title">{s.connect}</h2>
          <ul className="obd-connect">
            {[
              ['Bluetooth LE', answer(bluetooth)],
              [s.classic, answer(serial)],
              ['Wi-Fi', s.wifi],
            ].map(([name, state]) => (
              <li key={name}>
                <strong>{name}</strong>
                <span className="field-hint">{state}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <ToolFooter
        tool={TOOL}
        credits={[
          { name: 'OBDb', url: 'https://github.com/OBDb', license: 'CC BY-SA 4.0' },
          { name: 'OBDex', url: 'https://github.com/foerbsnavi/OBDex', license: 'CC0 1.0' },
        ]}
        how={s.how}
        faq={s.faq}
      />
    </section>
  );
}
