/** Largest centred rect with pixel aspect `ratio` (or the full image). */
export function centeredRect(ratio, imageWidth, imageHeight) {
  if (!ratio) return { x: 0, y: 0, w: 1, h: 1 };
  const imageRatio = imageWidth / imageHeight;
  if (ratio > imageRatio) {
    const h = imageRatio / ratio;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  const w = ratio / imageRatio;
  return { x: (1 - w) / 2, y: 0, w, h: 1 };
}
