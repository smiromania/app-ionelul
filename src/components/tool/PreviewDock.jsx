import { useEffect, useRef, useState } from 'react';
import { TbX } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';

const PHONE = '(max-width: 860px)';
const BOX = 112;

// The image or canvas to mirror: one marked data-dock, else the last image (the result in a before/after view), else the first canvas.
function source(root) {
  const marked = root.querySelector('[data-dock]');
  if (marked?.width && marked.height) return { el: marked, w: marked.width, h: marked.height };
  const images = root.querySelectorAll('img');
  const img = images[images.length - 1];
  if (img?.complete && img.naturalWidth) return { el: img, w: img.naturalWidth, h: img.naturalHeight };
  const canvas = root.querySelector('canvas');
  if (canvas?.width && canvas.height) return { el: canvas, w: canvas.width, h: canvas.height };
  return null;
}

/**
 * Wraps a tool's live preview. On phones, once the preview scrolls out above
 * the screen, a small copy of it stays in the corner; tapping it scrolls back.
 */
export default function PreviewDock({ children, ...props }) {
  const { t } = useI18n();
  const ref = useRef(null);
  const miniRef = useRef(null);
  const dockRef = useRef(null);
  const [past, setPast] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const el = ref.current;
    const media = window.matchMedia(PHONE);
    const observer = new IntersectionObserver(([entry]) => {
      const above = !entry.isIntersecting && entry.boundingClientRect.bottom < 0;
      setPast(media.matches && above);
      if (entry.isIntersecting) setDismissed(false);
    });
    observer.observe(el);
    // Observing again reports the current state for the new screen width.
    const onMedia = () => {
      observer.unobserve(el);
      observer.observe(el);
    };
    media.addEventListener('change', onMedia);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', onMedia);
    };
  }, []);

  const shown = past && !dismissed;

  // Canvases change without events, so copy a few times a second while shown.
  useEffect(() => {
    if (!shown) return undefined;
    const draw = () => {
      // Just under the sticky navbar, whose height changes when it wraps.
      const nav = document.querySelector('.navbar');
      if (dockRef.current) dockRef.current.style.top = `${(nav?.getBoundingClientRect().bottom ?? 0) + 12}px`;
      const mini = miniRef.current;
      const src = source(ref.current);
      setEmpty(!src);
      if (!mini || !src) return;
      const scale = Math.min(BOX / src.w, BOX / src.h);
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(src.w * scale));
      const h = Math.max(1, Math.round(src.h * scale));
      if (mini.width !== w * dpr || mini.height !== h * dpr) {
        mini.width = w * dpr;
        mini.height = h * dpr;
        mini.style.width = `${w}px`;
        mini.style.height = `${h}px`;
      }
      const ctx = mini.getContext('2d');
      ctx.clearRect(0, 0, mini.width, mini.height);
      ctx.drawImage(src.el, 0, 0, mini.width, mini.height);
    };
    draw();
    const timer = setInterval(draw, 150);
    return () => clearInterval(timer);
  }, [shown]);

  const back = () => {
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
  };

  return (
    <>
      <div ref={ref} {...props}>
        {children}
      </div>
      {shown && (
        <div ref={dockRef} className="preview-dock" hidden={empty} data-testid="preview-dock">
          <button type="button" className="preview-dock__show" onClick={back}>
            <canvas ref={miniRef} aria-hidden="true" />
            <span className="visually-hidden">{t.tool.previewDock.show}</span>
          </button>
          <button type="button" className="preview-dock__hide" onClick={() => setDismissed(true)}>
            <TbX aria-hidden="true" />
            <span className="visually-hidden">{t.tool.previewDock.hide}</span>
          </button>
        </div>
      )}
    </>
  );
}
