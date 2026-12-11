import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { TbPictureInPicture } from 'react-icons/tb';
import useJobActivity from '../../hooks/useJobActivity';
import useI18n from '../../i18n/useI18n';

const PIP_STYLE = `
  body { margin: 0; display: grid; place-content: center; gap: 10px; min-height: 100vh; padding: 16px;
    box-sizing: border-box; background: #0a0f0c; color: #e9ede9; font: 15px/1.4 'IBM Plex Sans', system-ui, sans-serif; }
  h1 { margin: 0; font-size: 14px; color: #aab6ad; font-weight: 600; }
  .bar { height: 10px; border-radius: 5px; background: #1f2b25; overflow: hidden; }
  .bar span { display: block; height: 100%; background: #72c506; transition: width .3s; }
  p { margin: 0; font-variant-numeric: tabular-nums; }
`;

/**
 * Moves a long job's progress into an always-on-top mini window (Document
 * Picture-in-Picture), so the reader can switch tabs or apps and still watch it.
 * The window closes on its own when the job ends and this unmounts. While
 * mounted it also keeps the screen awake and badges the app icon at the end
 * (see useJobActivity).
 *
 * @param {object} props
 * @param {number} props.value  Progress, 0 to 1.
 * @param {string} props.text   Current status line.
 */
export default function JobPip({ value, text }) {
  const { t } = useI18n();
  const s = t.tool.pip;
  const [win, setWin] = useState(null);
  const supported = typeof window !== 'undefined' && Boolean(window.documentPictureInPicture);
  useJobActivity();

  useEffect(() => () => win?.close(), [win]);

  if (!supported) return null;

  async function open() {
    try {
      const pip = await window.documentPictureInPicture.requestWindow({ width: 340, height: 140 });
      const style = pip.document.createElement('style');
      style.textContent = PIP_STYLE;
      pip.document.head.append(style);
      pip.document.title = document.title;
      pip.addEventListener('pagehide', () => setWin(null), { once: true });
      setWin(pip);
    } catch {
      // Refused without a user gesture or by the browser: nothing to show.
    }
  }

  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);

  return (
    <>
      <button type="button" className="social-btn" onClick={open} disabled={Boolean(win)}>
        <TbPictureInPicture aria-hidden="true" /> {s.open}
      </button>
      {win &&
        createPortal(
          <>
            <h1>{document.title}</h1>
            <div className="bar">
              <span style={{ width: `${percent}%` }} />
            </div>
            <p>{text || `${percent}%`}</p>
          </>,
          win.document.body,
        )}
    </>
  );
}
