import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, StaticRouter, useLocation } from 'react-router-dom';
import { AnimatePresence, LazyMotion, m, useReducedMotion } from 'framer-motion';
import Loading from './components/Loading';
import Navbar from './components/Navbar';
import RouteScroll from './components/RouteScroll';
import Footer from './components/Footer';
import Feedback from './pages/Feedback';
import BackgroundRemover from './pages/tools/BackgroundRemover';
import DocumentScanner from './pages/tools/DocumentScanner';
import EFactura from './pages/tools/EFactura';
import ImageCompressor from './pages/tools/ImageCompressor';
import ImageConverter from './pages/tools/ImageConverter';
import ImageResizer from './pages/tools/ImageResizer';
import ImageMetadata from './pages/tools/ImageMetadata';
import BlurFaces from './pages/tools/BlurFaces';
import PassportPhoto from './pages/tools/PassportPhoto';
import ImagesToPdf from './pages/tools/ImagesToPdf';
import OcrTool from './pages/tools/OcrTool';
import PdfTools from './pages/tools/PdfTools';
import QrGenerator from './pages/tools/QrGenerator';
import QrScanner from './pages/tools/QrScanner';
import BarcodeGenerator from './pages/tools/BarcodeGenerator';
import WordCounter from './pages/tools/WordCounter';
import CaseConverter from './pages/tools/CaseConverter';
import TextDiff from './pages/tools/TextDiff';
import Diacritics from './pages/tools/Diacritics';
import PasswordGenerator from './pages/tools/PasswordGenerator';
import FileChecksum from './pages/tools/FileChecksum';
import ColorConverter from './pages/tools/ColorConverter';
import ContrastChecker from './pages/tools/ContrastChecker';
import ColorPalette from './pages/tools/ColorPalette';
import ImageUpscaler from './pages/tools/ImageUpscaler';
import SpeechToText from './pages/tools/SpeechToText';
import Home from './pages/Home';
import NotFound from './pages/NotFound';
import useI18n from './i18n/useI18n';
import { prerenderedRoutes } from './seo/siteMeta';
import './App.css';

/**
 * Which component renders each page key in siteMeta.js's `pages` map. Tool
 * pages are added here as each tool is built.
 */
const PAGE_BY_KEY = {
  home: Home,
  feedback: Feedback,
  'background-remover': BackgroundRemover,
  'document-scanner': DocumentScanner,
  'e-factura': EFactura,
  'pdf-tools': PdfTools,
  'images-to-pdf': ImagesToPdf,
  'image-compressor': ImageCompressor,
  'image-resizer': ImageResizer,
  'image-converter': ImageConverter,
  'passport-photo': PassportPhoto,
  'blur-faces': BlurFaces,
  'image-metadata': ImageMetadata,
  ocr: OcrTool,
  'qr-generator': QrGenerator,
  'qr-scanner': QrScanner,
  'barcode-generator': BarcodeGenerator,
  'word-counter': WordCounter,
  'case-converter': CaseConverter,
  'text-diff': TextDiff,
  'romanian-diacritics': Diacritics,
  'password-generator': PasswordGenerator,
  'file-checksum': FileChecksum,
  'color-converter': ColorConverter,
  'contrast-checker': ContrastChecker,
  'color-palette': ColorPalette,
  'image-upscaler': ImageUpscaler,
  'speech-to-text': SpeechToText,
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
  const reduceMotion = useReducedMotion();
  const offset = reduceMotion ? 0 : 8;
  const transition = reduceMotion ? REDUCED_TRANSITION : PAGE_TRANSITION;

  const wrap = (page) => (
    <MotionSection
      className="route-view"
      initial={{ opacity: 0, y: offset }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -offset }}
      transition={transition}
    >
      <RouteScroll />
      {page}
    </MotionSection>
  );

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          {/* Derived from siteMeta.js so a path can't exist here without also
              getting a prerendered HTML file in every locale, or vice versa. */}
          {prerenderedRoutes.map(({ path, key }) => {
            const Page = PAGE_BY_KEY[key];
            return <Route key={path} path={path} element={wrap(<Page />)} />;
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
