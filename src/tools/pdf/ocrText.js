/**
 * Tesseract's output as lines and paragraphs, with guesses dropped. Kept
 * apart from the worker setup so the MCP server can use it in Node.
 */

/**
 * Confidence floors (0-100). Photos and drawings make Tesseract "read"
 * noise like "5 Fad - <= 5"; real text scores far higher, so low-confidence
 * words, and paragraphs that are mostly guesses, are dropped.
 */
const MIN_WORD_CONFIDENCE = 30;
const MIN_PARAGRAPH_CONFIDENCE = 55;

/**
 * Recognizes one rendered page.
 *
 * @returns {Promise<{ text: string, width: number, height: number,
 *   lines: Array<{ text: string, bbox: object, words: Array<{ text: string, bbox: {x0,y0,x1,y1}, confidence: number }> }>,
 *   paragraphs: string[], paragraphLines: string[][], confidence: number }>}
 *   Boxes are in canvas pixels; `paragraphs` joins lines (re-joining hyphenated
 *   words), `paragraphLines` keeps the original line breaks.
 */
/**
 * Romanian uses comma-below Ș/ș and Ț/ț; the model often outputs the
 * older cedilla forms (Ş ş Ţ ţ), which look similar but break search.
 */
const ROMANIAN_COMMAS = { Ş: 'Ș', ş: 'ș', Ţ: 'Ț', ţ: 'ț' };
const fixRomanian = (text) => text.replace(/[ŞşŢţ]/g, (c) => ROMANIAN_COMMAS[c]);

export async function recognize(worker, canvas, { romanian = false } = {}) {
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
  const clean = romanian ? fixRomanian : (text) => text;
  const lines = [];
  const paragraphs = [];
  const allParagraphLines = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      const allWords = (paragraph.lines ?? []).flatMap((line) => line.words ?? []);
      // Weighted by length: a sliver of a cut-off line reads as a few short
      // zero-confidence scraps, which must not sink the long words around it.
      const chars = allWords.reduce((sum, word) => sum + word.text.trim().length, 0);
      const average = allWords.reduce((sum, word) => sum + word.confidence * word.text.trim().length, 0) / Math.max(1, chars);
      if (average < MIN_PARAGRAPH_CONFIDENCE) continue;
      const paragraphLines = [];
      for (const line of paragraph.lines ?? []) {
        const words = (line.words ?? [])
          .filter((word) => word.text.trim() && word.confidence >= MIN_WORD_CONFIDENCE)
          .map((word) => ({ text: clean(word.text), bbox: word.bbox, confidence: word.confidence }));
        if (!words.length) continue;
        const text = words.map((word) => word.text).join(' ');
        lines.push({ text, bbox: line.bbox, words });
        paragraphLines.push(text);
      }
      if (paragraphLines.length) {
        paragraphs.push(paragraphLines.join(' ').replace(/-\s(?=\p{Ll})/gu, ''));
        allParagraphLines.push(paragraphLines);
      }
    }
  }
  return {
    text: clean(data.text ?? ''),
    width: canvas.width,
    height: canvas.height,
    lines,
    paragraphs,
    paragraphLines: allParagraphLines,
    confidence: data.confidence ?? 0,
  };
}
