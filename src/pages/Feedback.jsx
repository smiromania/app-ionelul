import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TbSend } from 'react-icons/tb';
import { tools } from '../data/tools';
import useIsClient from '../hooks/useIsClient';
import useSeo from '../hooks/useSeo';
import useI18n from '../i18n/useI18n';
import { EMAIL, pageMeta } from '../seo/siteMeta';

/**
 * FormSubmit relays a JSON POST to contact@ionelul.com, so the static site
 * needs no backend. The path is the random alias FormSubmit issued when the
 * form was activated: it keeps the address out of the shipped JS.
 */
const FEEDBACK_ENDPOINT = 'https://formsubmit.co/ajax/81fcba63687596446a247926b2dde6f6';

/** A fresh sum on every load, wrong answer and sent message; held only in memory. */
function newQuestion(previous) {
  const pick = () => 2 + Math.floor(Math.random() * 8);
  let next;
  do next = { a: pick(), b: pick() };
  while (previous && next.a === previous.a && next.b === previous.b);
  return next;
}

export default function Feedback() {
  const { locale, t } = useI18n();
  useSeo({ locale, ...pageMeta(locale, 'feedback'), basePath: '/feedback' });

  // Tool pages link here as /feedback?tool=<id> to preselect themselves.
  const [searchParams] = useSearchParams();
  const presetTool = tools.some((tool) => tool.id === searchParams.get('tool'))
    ? searchParams.get('tool')
    : '';

  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  // Shown only after hydration: a random sum in the prerendered HTML would not match.
  const isClient = useIsClient();
  const [question, setQuestion] = useState(() => newQuestion());
  const [captchaWrong, setCaptchaWrong] = useState(false);
  const f = t.feedback;

  async function handleSubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));

    // Honeypot: real people never see or fill this field.
    if (data._honey) return;

    if (Number(data.captcha) !== question.a + question.b) {
      setCaptchaWrong(true);
      setQuestion(newQuestion(question));
      const field = event.currentTarget.elements.captcha;
      if (field) {
        field.value = '';
        field.focus();
      }
      return;
    }
    setCaptchaWrong(false);

    setStatus('sending');
    try {
      const toolName = data.tool ? t.tools[data.tool].name : '-';
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: `[app.ionelul.com] ${f.types[data.type]}: ${toolName}`,
          _template: 'table',
          _captcha: 'false',
          ...(data.email ? { _replyto: data.email } : {}),
          type: f.types[data.type],
          tool: toolName,
          message: data.message,
          email: data.email || '-',
          language: locale,
          page: window.location.href,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // FormSubmit reports rejections with HTTP 200 and success "false".
      const result = await response.json();
      if (String(result.success) !== 'true') throw new Error(result.message);
      setQuestion(newQuestion(question));
      setStatus('sent');
    } catch {
      setStatus('error');
    }
  }

  return (
    <section className="tab-section">
      <h1>{f.heading}</h1>
      <p className="section-lead">{f.lead}</p>

      {status === 'sent' ? (
        <div className="form-status form-status--ok" role="status">
          <p>{f.success}</p>
          <button type="button" className="social-btn" onClick={() => setStatus('idle')}>
            {f.sendAnother}
          </button>
        </div>
      ) : (
        <form className="feedback-form" onSubmit={handleSubmit}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="fb-type">{f.typeLabel}</label>
              <select id="fb-type" name="type" defaultValue="bug">
                {Object.entries(f.types).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="fb-tool">{f.toolLabel}</label>
              <select id="fb-tool" name="tool" defaultValue={presetTool} key={presetTool}>
                <option value="">{f.toolNone}</option>
                {tools.map((tool) => (
                  <option key={tool.id} value={tool.id}>
                    {t.tools[tool.id].name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="fb-message">{f.messageLabel}</label>
            <textarea
              id="fb-message"
              name="message"
              rows={6}
              required
              minLength={5}
              maxLength={5000}
              placeholder={f.messagePlaceholder}
            />
          </div>

          <div className="field">
            <label htmlFor="fb-email">{f.emailLabel}</label>
            <input
              id="fb-email"
              name="email"
              type="email"
              autoComplete="email"
              aria-describedby="fb-email-hint"
            />
            <small id="fb-email-hint" className="field-hint">
              {f.emailHint}
            </small>
          </div>

          {isClient && (
            <div className="field">
              <label htmlFor="fb-captcha">
                {f.captchaLabel.replace('{a}', question.a).replace('{b}', question.b)}
              </label>
              <input
                id="fb-captcha"
                name="captcha"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                required
                aria-invalid={captchaWrong}
                aria-describedby={captchaWrong ? 'fb-captcha-error' : undefined}
              />
              {captchaWrong && (
                <small id="fb-captcha-error" className="field-hint field-error" role="alert">
                  {f.captchaError}
                </small>
              )}
            </div>
          )}

          {/* display:none, not visually-hidden: autofill skips unrendered fields, so it cannot trip the honeypot. */}
          <input type="text" name="_honey" hidden tabIndex={-1} autoComplete="off" />

          {status === 'error' && (
            <p className="form-status form-status--error" role="alert">
              {f.error}{' '}
              <a href={`mailto:${EMAIL}`} className="link-normal">
                {EMAIL}
              </a>
              .
            </p>
          )}

          <button type="submit" className="contact-btn" disabled={status === 'sending'}>
            <TbSend aria-hidden="true" /> {status === 'sending' ? f.sending : f.submit}
          </button>
        </form>
      )}
    </section>
  );
}
