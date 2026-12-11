import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, StaticRouter, matchPath, useLocation } from 'react-router-dom';
import { stripLocale } from './i18n/locales';
import { AnimatePresence, LazyMotion, m, useReducedMotion } from 'framer-motion';
import Loading from './components/Loading';
import Navbar from './components/Navbar';
import RelatedTools from './components/RelatedTools';
import RouteScroll from './components/RouteScroll';
import { playMatrixWave } from './components/matrixWave';
import AccessibilityMenu from './components/AccessibilityMenu';
import NewsToast from './components/NewsToast';
import ShareToast from './components/ShareToast';
import Footer from './components/Footer';
import Feedback from './pages/Feedback';
import Home from './pages/Home';
import Mcp from './pages/Mcp';
import Changelog from './pages/Changelog';
import NotFound from './pages/NotFound';
import useAccessibility from './hooks/useAccessibility';
import useI18n from './i18n/useI18n';
import { prerenderedRoutes } from './seo/siteMeta';
import { TOOL_PAGES } from './pages/tools/loaders';
import { tools } from './data/tools';
import { CRAFT_BY_ID } from './data/craftApps';
import './App.css';


/**
 * Which component renders each page key in siteMeta.js's `pages` map. Tool
 * pages are code-split (see pages/tools/loaders.js); add new ones there.
 */
const PAGE_BY_KEY = {
  home: Home,
  feedback: Feedback,
  mcp: Mcp,
  changelog: Changelog,
  ...Object.fromEntries(Object.entries(TOOL_PAGES).map(([id, load]) => [id, lazy(load)])),
};

const PAGE_TRANSITION = { duration: 0.18, ease: [0.4, 0, 0.2, 1] };
const INSTANT = { duration: 0 };
const REDUCED_TRANSITION = { duration: 0.01 };
const MotionSection = m.div;

/** Loaded after first paint; see src/motion-features.js for why. */
const loadMotionFeatures = () => import('./motion-features').then((mod) => mod.default);

/** Starts fetching the code of the page at `pathname`; resolves when it can render. */
const preloadPage = (pathname) => {
  const route = prerenderedRoutes.find(({ path }) => matchPath(path, pathname));
  return Promise.resolve(route && TOOL_PAGES[route.key]?.()).catch(() => {});
};

/**
 * Page transitions. A matrix wave covers the screen and the next page swaps in
 * underneath it, once its code has loaded. Neither plays on first load
 * (`initial={false}`), so prerendered markup is never mid-animation or hidden.
 */
function AnimatedRoutes() {
  const location = useLocation();
  const a11y = useAccessibility();
  const reduceMotion = useReducedMotion() || a11y.motion;
  const offset = reduceMotion ? 0 : 8;
  const transition = reduceMotion ? REDUCED_TRANSITION : PAGE_TRANSITION;

  // The routes render `shown`, which trails the URL while a wave is on screen.
  const [shown, setShown] = useState(location);
  const [leaving, setLeaving] = useState(false);
  const shownKey = useRef(stripLocale(location.pathname));
  const target = useRef(location);
  const ready = useRef(true);
  const wave = useRef(null);

  useEffect(() => {
    target.current = location;
    const key = stripLocale(location.pathname);
    if (key === shownKey.current || reduceMotion) {
      wave.current?.cancel();
      shownKey.current = key;
      setLeaving(false);
      setShown(location);
      return;
    }
    const pending = { done: false };
    ready.current = pending;
    preloadPage(location.pathname).then(() => { pending.done = true; });
    if (wave.current && !wave.current.covered()) return;
    wave.current?.cancel();
    setLeaving(true);
    const current = playMatrixWave({
      isReady: () => ready.current.done,
      onCover: () => {
        shownKey.current = stripLocale(target.current.pathname);
        setLeaving(false);
        setShown(target.current);
      },
      onEnd: () => { if (wave.current === current) wave.current = null; },
    });
    wave.current = current;
  }, [location, reduceMotion]);

  useEffect(() => () => wave.current?.cancel(), []);

  // Fetches a page's code as soon as the reader shows intent to open it.
  useEffect(() => {
    const warm = new Set();
    const onIntent = (event) => {
      const link = event.target.closest?.('a[href]');
      if (!link || link.origin !== window.location.origin || warm.has(link.pathname)) return;
      warm.add(link.pathname);
      preloadPage(link.pathname);
    };
    const events = ['pointerover', 'focusin', 'touchstart'];
    for (const type of events) document.addEventListener(type, onIntent, { passive: true });
    return () => {
      for (const type of events) document.removeEventListener(type, onIntent);
    };
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-route-leaving', leaving);
  }, [leaving]);

  const wrap = (page, key) => (
    <MotionSection
      className="route-view"
      initial={{ opacity: 0, y: offset }}
      animate={{ opacity: 1, y: 0 }}
      exit={leaving ? { opacity: 0, transition: INSTANT } : { opacity: 0, y: -offset }}
      transition={transition}
    >
      <RouteScroll />
      {/* Related tools sit inside the boundary: outside it they showed alone, centred, until the page's code arrived. */}
      <Suspense fallback={<div className="route-loading" aria-hidden="true" />}>
        {page}
        {tools.some((tool) => tool.id === key) && <RelatedTools id={key} placement="side" />}
      </Suspense>
    </MotionSection>
  );

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <AnimatePresence mode="wait" initial={false}>
        {/* Keyed by the path without its locale: switching language keeps the
            same page mounted, with whatever the user was working on. */}
        <Routes location={shown} key={stripLocale(shown.pathname)}>
          {/* Derived from siteMeta.js so a path can't exist here without also
              getting a prerendered HTML file in every locale, or vice versa. */}
          {prerenderedRoutes.map(({ path, key }) => {
            const Page = PAGE_BY_KEY[key];
            return <Route key={path} path={path} element={wrap(<Page />, key)} />;
          })}
          <Route path="*" element={wrap(<NotFound />)} />
        </Routes>
      </AnimatePresence>
    </LazyMotion>
  );
}

function Shell() {
  const { t } = useI18n();
  // The Craft apps get the whole screen: a slim navbar and no footer.
  const craft = CRAFT_BY_ID[stripLocale(useLocation().pathname).replace(/^\/|\/$/g, '')];

  // Decorative intro overlay, dismissed on the first animation frame after
  // mount so it never holds back Largest Contentful Paint.
  const [introDone, setIntroDone] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setIntroDone(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">
        {t.skipLink}
      </a>

      <div className={craft ? 'app-container app-container--craft' : 'app-container'}>
        <Navbar craft={craft} />
        <main className="content" id="main">
          <AnimatedRoutes />
        </main>
        {!craft && <Footer />}
      </div>

      <AccessibilityMenu />
      <ShareToast />
      <NewsToast hidden={Boolean(craft)} />
      <Loading hidden={introDone} />
    </>
  );
}

/**
 * Pages are imported eagerly rather than through `lazy()`, so every route
 * prerenders inline for crawlers that don't run JS (see the main site's
 * App.jsx for the full reasoning).
 *
 * @param {object} props
 * @param {string} [props.location] Set only by the build-time prerender.
 */
function App({ location }) {
  const Router = location ? StaticRouter : BrowserRouter;
  const routerProps = location ? { location } : {};

  return (
    <Router {...routerProps}>
      <Shell />
    </Router>
  );
}

export default App;
