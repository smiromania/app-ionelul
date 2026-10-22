/**
 * Runs text through each step of a translation route (see languages.js),
 * one chunk at a time. Shared by the web worker and the MCP server, which
 * bring their own Transformers.js pipelines.
 */

/**
 * @param {string[]} chunks  Blank ones (empty lines kept for layout) are passed through.
 * @param {{ model: string, prefix?: string, src?: string, tgt?: string }[]} steps
 * @param {{ getPipeline: (model: string) => Promise<any>, Tensor: any, onChunk?: (done: number, total: number) => void }} options
 * @returns {Promise<string[]>}
 */
export async function runSteps(chunks, steps, { getPipeline, Tensor, onChunk }) {
  const keep = chunks.map((chunk) => chunk.trim() !== '');
  // Curly apostrophes trip up the OPUS-MT tokenizers ("tomorrow’s" -> "tomorrow, s").
  let current = chunks.filter((_, i) => keep[i]).map((chunk) => chunk.replace(/[’‘]/g, "'"));
  const total = current.length * steps.length;
  let done = 0;
  onChunk?.(done, total);
  for (const step of steps) {
    const translator = await getPipeline(step.model);
    const next = [];
    if (step.prefix) {
      // Multi-target OPUS models need a target token such as >>pt<< first, which
      // Transformers.js' Marian tokenizer splits up: it is put in by id instead,
      // one chunk at a time (batches would need padding, which this model mishandles).
      const prefixId = translator.tokenizer._tokenizer.token_to_id(step.prefix);
      for (const text of current) {
        const ids = [prefixId, ...translator.tokenizer.encode(text)];
        const input_ids = new Tensor('int64', ids.map(BigInt), [1, ids.length]);
        const attention_mask = new Tensor('int64', ids.map(() => 1n), [1, ids.length]);
        const output = await translator.model.generate({ input_ids, attention_mask, max_new_tokens: 512 });
        next.push(translator.tokenizer.batch_decode(output, { skip_special_tokens: true })[0]);
        onChunk?.(++done, total);
      }
    } else {
      // One chunk per call: batches are padded, and padded inputs come back with
      // garbage after the translation (repeats, other languages).
      const options = { max_new_tokens: 512, ...(step.src ? { src_lang: step.src, tgt_lang: step.tgt } : {}) };
      for (const text of current) {
        const [output] = await translator(text, options);
        next.push(output.translation_text);
        onChunk?.(++done, total);
      }
    }
    current = next;
  }
  let k = 0;
  return chunks.map((chunk, i) => (keep[i] ? current[k++] : chunk));
}
