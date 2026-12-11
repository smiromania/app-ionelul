import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { TbSparkles, TbX } from 'react-icons/tb';
import { NEWS_ID, NEWS_KEY } from '../data/news';
import { followSection } from '../hooks/followSection';
import useI18n from '../i18n/useI18n';

let closedHere = false;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function isOpen() {
  if (closedHere) return false;
  try {
    return localStorage.getItem(NEWS_KEY) !== NEWS_ID;
  } catch {
    return true;
  }
}

/** Announces the newest tools once, until the visitor closes it. */
export default function NewsToast({ hidden }) {
  const { t, to } = useI18n();
  const navigate = useNavigate();
  const s = t.news;
  // The prerendered page has no toast (server snapshot false); it appears after hydration.
  const open = useSyncExternalStore(subscribe, isOpen, () => false);

  function close() {
    closedHere = true;
    try {
      localStorage.setItem(NEWS_KEY, NEWS_ID);
    } catch {
      // Storage blocked: it stays closed only until the page reloads.
    }
    listeners.forEach((listener) => listener());
  }

  function show() {
    close();
    navigate({ pathname: to('/'), hash: '#category-design' });
    followSection('category-design');
  }

  if (!open || hidden) return null;

  return (
    <aside className="news-toast" aria-label={s.label}>
      <TbSparkles aria-hidden="true" className="news-toast__icon" />
      <div className="news-toast__body">
        <strong>{s.title}</strong>
        <p>{s.text}</p>
        <button type="button" className="news-toast__link" onClick={show}>
          {s.cta}
        </button>
      </div>
      <button type="button" className="icon-btn" onClick={close}>
        <TbX aria-hidden="true" />
        <span className="visually-hidden">{s.close}</span>
      </button>
    </aside>
  );
}
