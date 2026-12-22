import { useEffect, useRef, useState } from 'react';
import { TbPlayerStop } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import JobPip from './JobPip';

/**
 * Progress of a job that may first download an AI model.
 *
 * @param {object} props
 * @param {{ stage: 'starting' | 'download' | 'working', loaded?: number, total?: number, share?: number }} props.job
 * @param {() => void} props.onCancel
 */
export default function AiJob({ job, onCancel }) {
  const { t } = useI18n();
  const s = t.aiJob;
  const latest = useRef(0);
  const [left, setLeft] = useState(null);
  const share = job.stage === 'download' ? job.loaded / job.total : (job.share ?? 0);

  useEffect(() => {
    latest.current = share;
  });
  // Time left, from the speed so far.
  useEffect(() => {
    if (job.stage !== 'working') return undefined;
    const started = performance.now();
    const timer = setInterval(() => {
      const elapsed = (performance.now() - started) / 1000;
      if (elapsed > 3 && latest.current > 0) setLeft(Math.ceil((elapsed / latest.current) * (1 - latest.current)));
    }, 1000);
    return () => clearInterval(timer);
  }, [job.stage]);

  const pct = Math.round(Math.min(1, share) * 100);
  let text = s.starting;
  if (job.stage === 'download') text = s.download.replace('{pct}', pct).replace('{mb}', Math.round(job.total / 1e6));
  else if (job.stage === 'working') {
    text = s.working.replace('{pct}', pct);
    if (left) text += ` · ${s.left.replace('{time}', left < 60 ? s.seconds.replace('{n}', left) : s.minutes.replace('{n}', Math.ceil(left / 60)))}`;
  }
  return (
    <div className="ai-job" role="status">
      <progress className="tool-progress" max={100} value={job.stage === 'starting' ? undefined : pct} aria-label={text} />
      <p className="field-hint">{text}</p>
      <div className="tool-actions">
        <button type="button" className="social-btn" onClick={onCancel}>
          <TbPlayerStop aria-hidden="true" /> {s.cancel}
        </button>
        <JobPip value={share} text={text} />
      </div>
    </div>
  );
}
