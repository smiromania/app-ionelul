import { useEffect } from 'react';

const clearBadge = () => navigator.clearAppBadge?.().catch(() => {});

/**
 * While `active` (a long job is running) and the calling component is mounted:
 * keeps the screen awake (Screen Wake Lock), and if the job ends while the
 * reader is in another tab or app, marks the installed app's icon (Badging)
 * until they come back.
 *
 * @param {boolean} [active]
 */
export default function useJobActivity(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    let lock = null;
    let ended = false;
    const acquire = async () => {
      if (ended || document.hidden || !navigator.wakeLock) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (ended) lock.release();
      } catch {
        // Refused (battery saver, permissions policy): the job still runs.
      }
    };
    // The browser drops the lock whenever the page is hidden; take it back on return.
    const onVisible = () => {
      if (!document.hidden) {
        clearBadge();
        acquire();
      }
    };
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ended = true;
      lock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', onVisible);
      if (document.hidden) {
        navigator.setAppBadge?.().catch(() => {});
        document.addEventListener('visibilitychange', () => !document.hidden && clearBadge(), { once: true });
      }
    };
  }, [active]);
}
