import { useState } from 'react';
import { TbPlayerPlay } from 'react-icons/tb';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { CRAFT_BY_ID, craftCopy, craftRepo, craftSrc } from '../../data/craftApps';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';

const fill = (text, app) => text.replaceAll('{name}', app.name).replaceAll('{mb}', app.mb);

/**
 * One of the Craft apps, filling the screen under the slim navbar (App.jsx).
 * It loads only on request: the first visit downloads tens of MB. Until then
 * the stage shows what the app is, how it works and the FAQ.
 */
export default function CraftApp({ id }) {
  const { locale, t } = useI18n();
  const tool = tools.find((item) => item.id === id);
  const app = CRAFT_BY_ID[id];
  const s = t.craft;
  const copy = craftCopy(t, id);
  useSeo({ locale, ...pageMeta(locale, id), basePath: tool.path, jsonLd: pageJsonLd(locale, id) });

  const [started, setStarted] = useState(false);

  return (
    <section className="craft-page">
      <div className="craft-stage">
        {started ? (
          <iframe
            className="craft-frame"
            src={craftSrc(app)}
            title={fill(s.frameTitle, app)}
            allow="fullscreen; clipboard-read; clipboard-write; microphone; autoplay; local-fonts"
            allowFullScreen
          />
        ) : (
          <div className="craft-start">
            <div className="craft-start__intro">
              <ToolHeader tool={tool} lead={copy.lead} />
              <button type="button" className="contact-btn" onClick={() => setStarted(true)}>
                <TbPlayerPlay aria-hidden="true" /> {fill(s.start, app)}
              </button>
              <p className="field-hint">{fill(s.download, app)}</p>
              <p className="field-hint">{s.desktop}</p>
              <p className="field-hint">{s.privacy}</p>
              <p className="field-hint">{s.requirements}</p>
            </div>
            <ToolFooter
              tool={tool}
              credits={[{ name: `${app.name} ${app.version} (ArtCraft)`, url: craftRepo(app), license: 'MIT OR Apache-2.0' }]}
              how={copy.how}
              faq={copy.faq}
            />
          </div>
        )}
      </div>
    </section>
  );
}
