/**
 * Scrolls to a section of a page that is still arriving. Navigate with the
 * id as hash, so RouteScroll leaves the scroll alone; pages cross-fade, so
 * the old one sits above the section for a moment and it is scrolled to
 * again on every frame for about a second.
 */
export function followSection(id) {
  let frames = 60;
  const follow = () => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    if (--frames) requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
}
