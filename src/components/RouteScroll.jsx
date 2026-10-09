import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { stripLocale } from '../i18n/locales';

/**
 * Scroll position per history entry, so Back/Forward return to where you
 * were. Kept in sessionStorage so it also survives a reload of the tab.
 *
 * The browser can't do this by itself here: pages cross-fade, so the new
 * page mounts after the old one has faded out, long after the browser's own
 * restoration (or lack of it, on a link click) has happened. On phones that
 * left a tool opened from far down the home page scrolled to its bottom.
 */
const STORAGE_KEY = 'scroll-positions';
const MAX_ENTRIES = 50;

let positions = null;
let activeKey = null;
let activeBase = null;
let listening = false;
let saveFrame = 0;

function load() {
  if (positions) return positions;
  try {
    positions = new Map(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]'));
  } catch {
    positions = new Map();
  }
  return positions;
}

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...positions].slice(-MAX_ENTRIES)));
  } catch {
    // Private mode or storage full: restoration still works within the page's lifetime.
  }
}

function listen() {
  if (listening) return;
  listening = true;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener(
    'scroll',
    () => {
      if (activeKey == null || saveFrame) return;
      saveFrame = requestAnimationFrame(() => {
        saveFrame = 0;
        // Re-insert so the most recent entries are the ones kept.
        positions.delete(activeKey);
        positions.set(activeKey, Math.round(window.scrollY));
        persist();
      });
    },
    { passive: true },
  );
  window.addEventListener('pagehide', persist);
}

function scrollToY(top) {
  window.scrollTo({ top, left: 0, behavior: 'instant' });
}

/**
 * Rendered inside every page. A history entry seen before (Back/Forward,
 * reload) gets its saved position back; switching language on the same page
 * leaves the scroll alone; any other navigation starts at the top.
 *
 * Keyed by history entry rather than by navigation type: inside
 * <Routes location> React Router always reports "POP".
 */
export default function RouteScroll() {
  const location = useLocation();

  useLayoutEffect(() => {
    load();
    listen();
    // Positions saved from now on belong to this entry, not the one we came from.
    const previousBase = activeBase;
    activeKey = location.key;
    activeBase = stripLocale(location.pathname);
    if (location.hash) return;
    const saved = positions.get(location.key);
    if (saved == null) {
      // Switching language shows the same page: stay where the reader is.
      if (previousBase !== activeBase) scrollToY(0);
      return;
    }
    scrollToY(saved);
    // Content (fonts, images, results) can still be growing: try again once it has laid out.
    const frame = requestAnimationFrame(() => {
      if (Math.abs(window.scrollY - saved) > 2) scrollToY(saved);
    });
    return () => cancelAnimationFrame(frame);
  }, [location.key, location.pathname, location.hash]);

  return null;
}
