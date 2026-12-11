/**
 * Transformers.js on ONNX Runtime for Node, for the tools that run the web
 * app's Hugging Face models (background removal, speech, translation). It is
 * installed into the cache on first use (see install.js), and the models are
 * downloaded from the Hugging Face hub and cached next to it.
 */
import path from 'node:path';
import { CACHE, installed } from './install.js';

/* global __TRANSFORMERS_VERSION__ -- set by build.mjs */
const VERSION = __TRANSFORMERS_VERSION__;

let library;
function load() {
  library ??= installed('@huggingface/transformers', VERSION, () => import('@huggingface/transformers')).then((lib) => {
    lib.env.cacheDir = path.join(CACHE, 'huggingface');
    lib.env.allowLocalModels = false;
    return lib;
  });
  library.catch(() => (library = null));
  return library;
}

export const transformers = load;

const pipelines = new Map();
/** One pipeline per task, model and options, kept for the next call. */
export function pipeline(task, model, options) {
  const key = JSON.stringify([task, model, options]);
  if (!pipelines.has(key)) {
    const promise = load().then((lib) => lib.pipeline(task, model, { device: 'cpu', ...options }));
    promise.catch(() => pipelines.delete(key));
    pipelines.set(key, promise);
  }
  return pipelines.get(key);
}
