/**
 * Speech from text with Supertonic 3 on ONNX Runtime (see speak.js).
 * Follows Supertone's own web example (MIT).
 *
 * Messages in:  { type: 'speak', id, parts: [{ voice, text } | { voice, tag }], lang, speed, steps, pause }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', done, total }
 *               { type: 'result', id, samples, rate, cues: [{ text, start, end }] }
 *               { type: 'error', id, message }
 */
import { fetchModel, loadRuntime } from '../onnx/runtime';
import { CONFIG_URL, FILES, INDEXER_URL, TOTAL_BYTES, styleUrl } from './model';
import { speak, styleTensors } from './speak';

const CACHE = 'voice-models-v1';
const json = async (url) => JSON.parse(new TextDecoder().decode(await fetchModel(url, CACHE)));

let engine = null;
function getEngine() {
  engine ??= (async () => {
    const loaded = {};
    const report = (key) => (bytes) => {
      loaded[key] = bytes;
      self.postMessage({ type: 'download', loaded: Object.values(loaded).reduce((a, b) => a + b, 0), total: TOTAL_BYTES });
    };
    // The CPU keeps up with speech here, so there is no GPU path to fall back from.
    const { ort } = await loadRuntime({ gpu: false });
    const [config, indexer] = await Promise.all([json(CONFIG_URL), json(INDEXER_URL)]);
    const models = {};
    // One at a time: only one model's bytes are in memory next to the sessions.
    for (const [key, { url }] of Object.entries(FILES)) {
      models[key] = await ort.InferenceSession.create(await fetchModel(url, CACHE, report(key)), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    }
    return { ort, config, indexer, models, getStyle: (voice) => getStyle(ort, voice) };
  })().catch((error) => {
    engine = null;
    throw error;
  });
  return engine;
}

const styles = new Map();
function getStyle(ort, voice) {
  if (!styles.has(voice)) {
    styles.set(
      voice,
      json(styleUrl(voice))
        .then((style) => styleTensors(ort, style))
        .catch((error) => {
          styles.delete(voice);
          throw error;
        }),
    );
  }
  return styles.get(voice);
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'speak') return;
  try {
    const result = await speak(await getEngine(), data, (done, total) => self.postMessage({ type: 'progress', done, total }));
    self.postMessage({ type: 'result', id: data.id, ...result }, [result.samples.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
