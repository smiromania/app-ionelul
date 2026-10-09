import { useDeferredValue, useMemo, useState } from 'react';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import { intlLocale } from '../../i18n/locales';
import useI18n from '../../i18n/useI18n';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { LIMITS, smsInfo, textStats } from '../../tools/text/stats';

const TOOL = tools.find((tool) => tool.id === 'word-counter');

function duration(seconds, d) {
  if (seconds < 60) return d.seconds.replace('{n}', seconds);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? d.minutesSeconds.replace('{m}', minutes).replace('{s}', rest) : d.minutes.replace('{n}', minutes);
}

export default function WordCounter() {
  const { locale, t } = useI18n();
  const s = t.wordCounter;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [text, setText] = useState('');
  // Long texts: keep typing smooth, count a frame later.
  const deferred = useDeferredValue(text);
  const stats = useMemo(() => textStats(deferred), [deferred]);
  const sms = useMemo(() => smsInfo(deferred), [deferred]);
  const nf = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 });

  const main = [
    ['words', stats.words],
    ['chars', stats.chars],
    ['noSpaces', stats.noSpaces],
    ['sentences', stats.sentences],
    ['paragraphs', stats.paragraphs],
    ['reading', duration(stats.readingSeconds, s.duration)],
  ];

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <dl className="wc-stats" aria-live="polite">
            {main.map(([key, value]) => (
              <div key={key}>
                <dt>{s.stats[key]}</dt>
                <dd>{typeof value === 'number' ? nf.format(value) : value}</dd>
              </div>
            ))}
          </dl>
          <TextEditor id="wc-text" label={s.label} value={text} onChange={setText} rows={16} placeholder={s.placeholder} />
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <h2 className="panel-group__title">{s.details}</h2>
            <dl className="scan-fields wc-details">
              {[
                ['lines', nf.format(stats.lines)],
                ['unique', nf.format(stats.unique)],
                ['avgWord', s.units.chars.replace('{n}', nf.format(stats.avgWord))],
                ['avgSentence', s.units.words.replace('{n}', nf.format(stats.avgSentence))],
                ['speaking', duration(stats.speakingSeconds, s.duration)],
                ['longest', stats.longest || '–'],
              ].map(([key, value]) => (
                <div key={key} className="meta-row">
                  <dt>{s.stats[key]}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="panel-group">
            <h2 className="panel-group__title">{s.limits.heading}</h2>
            {LIMITS.filter((limit) => limit.id !== 'sms').map((limit) => {
              const over = stats.chars > limit.max;
              return (
                <div key={limit.id} className="wc-limit">
                  <div className="wc-limit__head">
                    <span>{s.limits[limit.id]}</span>
                    <span className={over ? 'wc-over' : ''}>
                      {nf.format(stats.chars)} / {limit.max}
                    </span>
                  </div>
                  <div className="wc-bar" role="presentation">
                    <span className={over ? 'wc-over' : ''} style={{ width: `${Math.min(100, (stats.chars / limit.max) * 100)}%` }} />
                  </div>
                </div>
              );
            })}
            <div className="wc-limit">
              <div className="wc-limit__head">
                <span>{s.limits.sms}</span>
                <span>{s.limits.smsParts.replace('{n}', sms.parts).replace('{chars}', sms.length)}</span>
              </div>
              <small className="field-hint">{sms.gsm ? s.limits.gsm : s.limits.unicode}</small>
            </div>
          </div>

          <div className="panel-group">
            <h2 className="panel-group__title">{s.keywords.heading}</h2>
            {stats.keywords.length ? (
              <table className="wc-keywords">
                <thead>
                  <tr>
                    <th scope="col">{s.keywords.word}</th>
                    <th scope="col">{s.keywords.count}</th>
                    <th scope="col">%</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.keywords.map((k) => (
                    <tr key={k.word}>
                      <td>{k.word}</td>
                      <td>{k.count}</td>
                      <td>{nf.format(k.density)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="field-hint">{s.keywords.empty}</p>
            )}
          </div>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
