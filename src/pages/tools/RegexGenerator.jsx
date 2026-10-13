import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TbCheck, TbClipboardCopy, TbPlayerPlay, TbX } from 'react-icons/tb';
import TextEditor from '../../components/tool/TextEditor';
import ToolFooter from '../../components/tool/ToolFooter';
import ToolHeader from '../../components/tool/ToolHeader';
import { tools } from '../../data/tools';
import useSeo from '../../hooks/useSeo';
import useI18n from '../../i18n/useI18n';
import { messages } from '../../i18n/messages';
import { pageJsonLd, pageMeta } from '../../seo/siteMeta';
import { copyText } from '../../tools/files';
import { fromExamples, fromMask, looksLikeMask, searchLibrary } from '../../tools/regex/generate';

const TOOL = tools.find((tool) => tool.id === 'regex-generator');
const MODES = ['examples', 'describe'];
const MASK_LEGEND = ['9', 'A', 'a', 'X', 'DD', 'MM', 'YYYY', 'HH', 'mm', '\\'];
const MAX_RESULTS = 12;

/** One pattern with copy and "open in the tester" buttons. */
function Result({ title, badge, pattern, flags, sample, children }) {
  const { t, to } = useI18n();
  const s = t.regexGen;
  const [copied, setCopied] = useState(false);
  const query = new URLSearchParams({ pattern, flags: flags.includes('g') ? flags : `g${flags}`, ...(sample ? { text: sample } : {}) });
  return (
    <li className="rxg-result">
      <div className="rxg-result__head">
        <strong>{title}</strong>
        {badge && <span className="rxg-badge">{badge}</span>}
      </div>
      <code className="rxg-result__pattern">
        /{pattern}/{flags}
      </code>
      {children}
      <div className="text-btn-row">
        <button
          type="button"
          className="text-btn"
          onClick={async () => {
            setCopied(await copyText(pattern));
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          <TbClipboardCopy aria-hidden="true" /> {copied ? t.textCommon.copied : s.copy}
        </button>
        <Link className="text-btn" to={`${to('/regex-tester')}?${query}`}>
          <TbPlayerPlay aria-hidden="true" /> {s.test}
        </Link>
      </div>
    </li>
  );
}

export default function RegexGenerator() {
  const { locale, t } = useI18n();
  const s = t.regexGen;
  useSeo({ locale, ...pageMeta(locale, TOOL.id), basePath: TOOL.path, jsonLd: pageJsonLd(locale, TOOL.id) });

  const [mode, setMode] = useState('examples');
  const [positives, setPositives] = useState('RO49 AAAA 1B31 0075 9384 0000\nRO66 BACX 0000 0012 3456 7890');
  const [negatives, setNegatives] = useState('DE89 3704 0044 0532 0130 00');
  const [whole, setWhole] = useState(true);
  const [description, setDescription] = useState('');

  const positiveList = positives.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const negativeList = negatives.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const candidates = useMemo(() => fromExamples(positives, negatives, { whole }), [positives, negatives, whole]);

  // Names in this language and in English, both searched.
  const names = useMemo(
    () => Object.fromEntries(Object.keys(s.library).map((id) => [id, `${s.library[id]} ${messages.en.regexGen.library[id]}`])),
    [s.library],
  );
  const library = useMemo(() => searchLibrary(description, names).slice(0, description.trim() ? MAX_RESULTS : undefined), [description, names]);
  const mask = looksLikeMask(description) ? fromMask(description.trim()) : null;

  return (
    <section className="tab-section tab-section--wide tab-section--xwide tool-page">
      <ToolHeader tool={TOOL} lead={s.lead} />

      <div className="bgr-workspace">
        <div className="pdf-main">
          <div className="segmented rxg-modes" role="radiogroup" aria-label={s.modeLabel}>
            {MODES.map((key) => (
              <label key={key} className={mode === key ? 'active' : ''}>
                <input type="radio" name="rxg-mode" value={key} checked={mode === key} onChange={() => setMode(key)} className="visually-hidden" />
                {s.modes[key]}
              </label>
            ))}
          </div>

          {mode === 'examples' ? (
            <>
              <TextEditor id="rxg-yes" label={s.positives} value={positives} onChange={setPositives} rows={6} placeholder={s.positivesPlaceholder} />
              <TextEditor id="rxg-no" label={s.negatives} value={negatives} onChange={setNegatives} rows={3} placeholder={s.negativesPlaceholder} />
              <label className="check-field">
                <input type="checkbox" checked={whole} onChange={(event) => setWhole(event.target.checked)} />
                {s.whole}
              </label>
              <small className="field-hint">{s.wholeHint}</small>

              <div className="field">
                <span className="rx-title">{s.results}</span>
                {candidates.length ? (
                  <ul className="rxg-results" aria-live="polite">
                    {candidates.map((candidate) => (
                      <Result
                        key={candidate.level}
                        title={s.levels[candidate.level].name}
                        badge={candidate.recommended ? s.recommended : null}
                        pattern={candidate.pattern}
                        flags={candidate.flags}
                        sample={[...positiveList, ...negativeList].join('\n')}
                      >
                        <small className="field-hint">{s.levels[candidate.level].text}</small>
                        <span className="rxg-checks__title">{s.shouldMatch}</span>
                        <ul className="rxg-checks">
                          {positiveList.map((text, i) => (
                            <li key={i} className={candidate.matched[i] ? 'ok' : 'bad'}>
                              {candidate.matched[i] ? <TbCheck aria-label={s.matches} /> : <TbX aria-label={s.misses} />} <code>{text}</code>
                            </li>
                          ))}
                        </ul>
                        {negativeList.length > 0 && (
                          <>
                            <span className="rxg-checks__title">{s.shouldNotMatch}</span>
                            <ul className="rxg-checks">
                              {negativeList.map((text, i) => (
                                <li key={i} className={candidate.leaked[i] ? 'bad' : 'ok'}>
                                  {candidate.leaked[i] ? <TbX aria-label={s.leaks} /> : <TbCheck aria-label={s.excluded} />} <code>{text}</code>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </Result>
                    ))}
                  </ul>
                ) : (
                  <p className="field-hint">{s.noExamples}</p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="rxg-describe">{s.describe}</label>
                <input
                  id="rxg-describe"
                  type="search"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={s.describePlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                />
                <small className="field-hint">{s.describeHint}</small>
              </div>

              <div className="field">
                <span className="rx-title">{description.trim() ? s.results : s.allPatterns}</span>
                {mask || library.length ? (
                  <ul className="rxg-results" aria-live="polite">
                    {mask && (
                      <Result title={s.fromFormat.replace('{format}', description.trim())} badge={s.format} pattern={`^${mask}$`} flags="" sample={description.trim()}>
                        <small className="field-hint">{s.formatHint}</small>
                      </Result>
                    )}
                    {library.map((entry) => (
                      <Result key={entry.id} title={s.library[entry.id]} pattern={entry.pattern} flags={entry.flags ?? ''} sample={entry.sample}>
                        <small className="field-hint">
                          {s.example} <code>{entry.sample}</code>
                        </small>
                      </Result>
                    ))}
                  </ul>
                ) : (
                  <p className="field-hint">{s.noResults}</p>
                )}
              </div>
            </>
          )}
        </div>

        <aside className="bgr-panel">
          <div className="panel-group">
            <h2 className="panel-group__title">{s.legendTitle}</h2>
            <dl className="rx-cheat">
              {MASK_LEGEND.map((token) => (
                <Fragment key={token}>
                  <dt>
                    <code>{token}</code>
                  </dt>
                  <dd>{s.legend[token]}</dd>
                </Fragment>
              ))}
            </dl>
            <p className="field-hint">{s.legendHint}</p>
          </div>
          <div className="panel-group">
            <h2 className="panel-group__title">{s.tipsTitle}</h2>
            <ul className="rxg-tips">
              {s.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
          <p className="field-hint">{s.privacy}</p>
        </aside>
      </div>

      <ToolFooter tool={TOOL} how={s.how} faq={s.faq} />
    </section>
  );
}
