import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, StaticRouter, useLocation } from 'react-router-dom';
import { stripLocale } from './i18n/locales';
import { AnimatePresence, LazyMotion, m, useReducedMotion } from 'framer-motion';
import Loading from './components/Loading';
import Navbar from './components/Navbar';
import RelatedTools from './components/RelatedTools';
import RouteScroll from './components/RouteScroll';
import AccessibilityMenu from './components/AccessibilityMenu';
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
const REDUCED_TRANSITION = { duration: 0.01 };
const MotionSection = m.div;

/** Loaded after first paint; see src/motion-features.js for why. */
const loadMotionFeatures = () => import('./motion-features').then((mod) => mod.default);

/**
 * Quick cross-fade between pages on navigation. It never plays on first load
 * (`initial={false}`), so prerendered markup is never mid-animation or hidden.
 */
function AnimatedRoutes() {
  const location = useLocation();
  const a11y = useAccessibility();
  const reduceMotion = useReducedMotion() || a11y.motion;
  const offset = reduceMotion ? 0 : 8;
  const transition = reduceMotion ? REDUCED_TRANSITION : PAGE_TRANSITION;

  const wrap = (page, key) => (
    <MotionSection
      className="route-view"
      initial={{ opacity: 0, y: offset }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -offset }}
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
        <Routes location={location} key={stripLocale(location.pathname)}>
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

      <div className="app-container">
        <Navbar />
        <main className="content" id="main">
          <AnimatedRoutes />
        </main>
        <Footer />
      </div>

      <AccessibilityMenu />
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
