/** Coordinate helpers with no dependencies, so pages can import them statically. */

/**
 * Maps a rectangle in a page's user space to fractions of the page as
 * displayed ({ x, y, w, h }, top-left origin), for any /Rotate.
 */
export function userRectToVisual(rect, box, rotation) {
  const r = ((rotation % 360) + 360) % 360;
  const odd = r === 90 || r === 270;
  const width = odd ? box.height : box.width;
  const height = odd ? box.width : box.height;
  const toVisual = (x, y) => {
    const ux = x - box.x;
    const uy = y - box.y;
    switch (r) {
      case 90:
        return [uy, box.width - ux];
      case 180:
        return [box.width - ux, box.height - uy];
      case 270:
        return [box.height - uy, ux];
      default:
        return [ux, uy];
    }
  };
  const corners = [
    toVisual(rect.x, rect.y),
    toVisual(rect.x + rect.width, rect.y + rect.height),
  ];
  const vx0 = Math.min(corners[0][0], corners[1][0]);
  const vx1 = Math.max(corners[0][0], corners[1][0]);
  const vy0 = Math.min(corners[0][1], corners[1][1]);
  const vy1 = Math.max(corners[0][1], corners[1][1]);
  return { x: vx0 / width, y: 1 - vy1 / height, w: (vx1 - vx0) / width, h: (vy1 - vy0) / height };
}
