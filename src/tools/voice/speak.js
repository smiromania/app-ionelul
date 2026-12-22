/**
 * The Supertonic 3 pipeline, shared by the browser worker and the MCP server:
 * a duration model, a text encoder, a flow-matching model run `steps` times,
 * and a vocoder.
 */
import { normalise } from './script';

/** A voice style file as the two tensors the models take. */
export function styleTensors(ort, style) {
  const tensor = ({ data, dims }) => new ort.Tensor('float32', Float32Array.from(data.flat(Infinity)), dims);
  return { ttl: tensor(style.style_ttl), dp: tensor(style.style_dp) };
}

const gaussian = () => Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random());

async function say({ ort, config, indexer, models, getStyle }, part, { lang, speed, steps }, onStep) {
  const style = await getStyle(part.voice);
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

/**
 * Reads `parts` ([{ voice, text }]) with `engine` ({ ort, config, indexer,
 * models, getStyle(voice) }), `pause` seconds apart.
 */
export async function speak(engine, { parts, pause, ...options }, onProgress = () => {}) {
  const total = parts.length * options.steps;
  let done = 0;
  onProgress(done, total);
  const spoken = [];
  for (const part of parts) spoken.push(await say(engine, part, options, () => onProgress(++done, total)));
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
