import { useState } from 'react';
import Audio from '../../components/codecs/Audio';
import Compare from '../../components/codecs/Compare';
import Inspect from '../../components/codecs/Inspect';
import Live from '../../components/codecs/Live';
import Support from '../../components/codecs/Support';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useIsClient from '../../hooks/useIsClient';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';

const TOOL = tools.find((tool) => tool.id === 'codec-lab');
const TABS = { support: Support, inspect: Inspect, compare: Compare, live: Live, audio: Audio };

export default function CodecLab() {
  const { locale, t } = useI18n();
  const s = t.codecLab;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });
  const [tab, setTab] = useState('support');
  const missing = useIsClient() && typeof VideoDecoder === 'undefined';
  const Tab = TABS[tab];

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page codec-lab">
      <ToolHeader tool={TOOL} lead={s.lead} />
      {missing && (
        <p className="form-status form-status--error" role="alert">
          {s.missing}
        </p>
      )}
      <div className="segmented segmented--wrap scan-modes codec-tabs" role="tablist" aria-label={s.tabsLabel}>
        {Object.keys(TABS).map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {s.tabs[id]}
          </button>
        ))}
      </div>
      <Tab key={tab} />
      <ToolFooter tool={TOOL} credits="codecLab" how={s.how} faq={s.faq} />
    </section>
  );
}
