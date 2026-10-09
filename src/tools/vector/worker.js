/** Traces pixels into SVG paths off the main thread; a large picture can take seconds. */
import ImageTracer from 'imagetracerjs';

self.onmessage = ({ data: { id, image, options } }) => {
  try {
    const svg = ImageTracer.imagedataToSVG(image, { ...options, viewbox: true, desc: false });
    self.postMessage({ id, svg });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
