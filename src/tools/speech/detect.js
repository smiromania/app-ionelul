/**
 * Whisper's own guess at the spoken language, from the first 30 seconds: the
 * likeliest language token after <|startoftranscript|>. Transformers.js has
 * no detection of its own and transcribes as English when no language is
 * given. Shared by the web worker and the MCP server.
 */
export async function detectSpokenLanguage(transcriber, samples, Tensor, rate = 16000) {
  const config = transcriber.model.generation_config;
  const { input_features } = await transcriber.processor(samples.subarray(0, 30 * rate));
  const start = new Tensor('int64', [BigInt(config.decoder_start_token_id)], [1, 1]);
  const { logits } = await transcriber.model({ input_features, decoder_input_ids: start });
  let best = null;
  for (const [token, id] of Object.entries(config.lang_to_id)) if (!best || logits.data[id] > logits.data[best.id]) best = { token, id };
  return best.token.slice(2, -2);
}
