/**
 * Speech from text with Supertonic 3 on ONNX Runtime: a duration model, a
 * text encoder, a flow-matching model run `steps` times, and a vocoder.
 * Follows Supertone's own web example (MIT).
 *
 * Messages in:  { type: 'speak', id, parts: [{ voice, text }], lang, speed, steps, pause }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', done, total }
 *               { type: 'result', id, samples, rate, cues: [{ text, start, end }] }
 *               { type: 'error', id, message }
 */
import { fetchModel, loadRuntime } from '../onnx/runtime';
import { CONFIG_URL, FILES, INDEXER_URL, TOTAL_BYTES, styleUrl } from './model';
import { normalise } from './script';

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
    return { ort, config, indexer, models };
  })().catch((error) => {
    engine = null;
    throw error;
  });
  return engine;
}

const styles = new Map();
function getStyle(ort, voice) {
  if (!styles.has(voice)) {
    const tensor = ({ data, dims }) => new ort.Tensor('float32', Float32Array.from(data.flat(Infinity)), dims);
    styles.set(
      voice,
      json(styleUrl(voice))
        .then((style) => ({ ttl: tensor(style.style_ttl), dp: tensor(style.style_dp) }))
        .catch((error) => {
          styles.delete(voice);
          throw error;
        }),
    );
  }
  return styles.get(voice);
}

const gaussian = () => Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random());

async function say({ ort, config, indexer, models }, part, { lang, speed, steps }, onStep) {
  const style = await getStyle(ort, part.voice);
  const text = normalise(part.text, lang);
  const ids = BigInt64Array.from({ length: text.length }, (_, i) => BigInt(indexer[text.charCodeAt(i)] ?? -1));
  const textIds = new ort.Tensor('int64', ids, [1, ids.length]);
  const textMask = new ort.Tensor('float32', new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
  const { duration } = await models.duration.run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
  const { text_emb: embedding } = await models.text.run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });

  const rate = config.ae.sample_rate;
  const samples = Math.floor((duration.data[0] / speed) * rate);
  const chunk = config.ae.base_chunk_size * config.ttl.chunk_compress_factor;
  const length = Math.max(1, Math.ceil(samples / chunk));
  const depth = config.ttl.latent_dim * config.ttl.chunk_compress_factor;
  const latentMask = new ort.Tensor('float32', new Float32Array(length).fill(1), [1, 1, length]);
  const total = new ort.Tensor('float32', Float32Array.of(steps), [1]);
  let latent = Float32Array.from({ length: depth * length }, gaussian);
  for (let step = 0; step < steps; step++) {
    const { denoised_latent: next } = await models.vector.run({
      noisy_latent: new ort.Tensor('float32', latent, [1, depth, length]),
      text_emb: embedding,
      style_ttl: style.ttl,
      latent_mask: latentMask,
      text_mask: textMask,
      current_step: new ort.Tensor('float32', Float32Array.of(step), [1]),
      total_step: total,
    });
    latent = Float32Array.from(next.data);
    onStep();
  }
  const { wav_tts: wave } = await models.vocoder.run({ latent: new ort.Tensor('float32', latent, [1, depth, length]) });
  return { samples: Float32Array.from(wave.data.subarray(0, samples)), rate };
}

async function speak({ parts, pause, ...options }) {
  const ready = await getEngine();
  const total = parts.length * options.steps;
  let done = 0;
  self.postMessage({ type: 'progress', done, total });
  const spoken = [];
  for (const part of parts) spoken.push(await say(ready, part, options, () => self.postMessage({ type: 'progress', done: ++done, total })));
  const { rate } = spoken[0];
  const gap = Math.round(pause * rate);
  const samples = new Float32Array(spoken.reduce((sum, piece) => sum + piece.samples.length, 0) + gap * (spoken.length - 1));
  const cues = [];
  let at = 0;
  spoken.forEach((piece, i) => {
    samples.set(piece.samples, at);
    cues.push({ text: parts[i].text, start: at / rate, end: (at + piece.samples.length) / rate });
    at += piece.samples.length + gap;
  });
  return { samples, rate, cues };
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'speak') return;
  try {
    const result = await speak(data);
    self.postMessage({ type: 'result', id: data.id, ...result }, [result.samples.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id: data.id, message: String(error?.message ?? error) });
  }
});
