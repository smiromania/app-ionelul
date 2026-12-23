/**
 * Subtitles as they are drawn on a video: the segments cut into short
 * captions, their look, and the word being said lit up. Whisper times
 * segments, not words, so words share a segment's time by their length.
 */
import { FONTS } from '../image/text';

export const PRESETS = {
  classic: { font: 'sans', size: 5, color: '#ffffff', active: '#ffffff', outline: 12, outlineColor: '#000000', box: 0, boxColor: '#000000', bold: true, upper: false, words: 12, highlight: 'none' },
  social: { font: 'impact', size: 9, color: '#ffffff', active: '#ffe600', outline: 16, outlineColor: '#000000', box: 0, boxColor: '#000000', bold: false, upper: true, words: 4, highlight: 'word' },
  karaoke: { font: 'sans', size: 6.5, color: '#ffffff', active: '#72c506', outline: 12, outlineColor: '#000000', box: 0, boxColor: '#000000', bold: true, upper: false, words: 7, highlight: 'fill' },
  boxed: { font: 'sans', size: 5, color: '#ffffff', active: '#5ccfff', outline: 0, outlineColor: '#000000', box: 75, boxColor: '#000000', bold: true, upper: false, words: 9, highlight: 'word' },
  single: { font: 'impact', size: 13, color: '#ffffff', active: '#ffffff', outline: 14, outlineColor: '#000000', box: 0, boxColor: '#000000', bold: false, upper: true, words: 1, highlight: 'none' },
};
export const HIGHLIGHTS = ['none', 'word', 'fill'];

/** Speakers' colours, in the order they are first heard. */
export const SPEAKER_COLORS = ['#ffffff', '#5ccfff', '#ffa3c7', '#a6f06a', '#ffb84d', '#c9a6ff'];

/** [{ start, end, color, words: [{ text, start, end }] }] with at most `perCaption` words each. */
export function toCaptions(segments, perCaption) {
  const captions = [];
  for (const { text, start, end, color } of segments) {
    const words = text.split(/\s+/).filter(Boolean);
    if (!words.length || end <= start) continue;
    const weights = words.map((word) => word.length + 1.5);
    const total = weights.reduce((a, b) => a + b, 0);
    let at = start;
    const timed = words.map((word, i) => {
      const from = at;
      at += ((end - start) * weights[i]) / total;
      return { text: word, start: from, end: at };
    });
    // Even groups: 9 words at most 4 a caption are 3 + 3 + 3, not 4 + 4 + 1.
    const groups = Math.ceil(timed.length / perCaption);
    for (let g = 0; g < groups; g++) {
      const group = timed.slice(Math.round((g * timed.length) / groups), Math.round(((g + 1) * timed.length) / groups));
      captions.push({ start: group[0].start, end: group[group.length - 1].end, color, words: group });
    }
  }
  return captions;
}

/** Draws the caption at `time`, if any, on a `width` × `height` picture. */
export function drawCaption(ctx, width, height, captions, style, time) {
  const caption = captions.find((item) => time >= item.start && time < item.end);
  if (!caption) return;
  // Sized by the short side, so a portrait video gets readable text too.
  const px = (style.size / 100) * Math.min(width, height) * 1.2;
  ctx.save();
  ctx.font = `${style.bold ? '700 ' : ''}${px}px ${FONTS[style.font]}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const space = ctx.measureText(' ').width;
  const rows = [];
  let row = null;
  for (const word of caption.words) {
    const text = style.upper ? word.text.toLocaleUpperCase() : word.text;
    const w = ctx.measureText(text).width;
    if (!row || row.width + space + w > width * 0.88) rows.push((row = { width: -space, words: [] }));
    row.words.push({ ...word, text, w, x: row.width + space });
    row.width += space + w;
  }
  const line = px * 1.25;
  const block = rows.length * line;
  const middle = Math.min(height - block / 2 - px * 0.2, Math.max(block / 2 + px * 0.2, (style.position / 100) * height));
  rows.forEach(({ words, width: rowWidth }, r) => {
    const left = (width - rowWidth) / 2;
    const y = middle - block / 2 + (r + 0.5) * line;
    if (style.box > 0) {
      ctx.globalAlpha = style.box / 100;
      ctx.fillStyle = style.boxColor;
      ctx.beginPath();
      ctx.roundRect(left - px * 0.35, y - line / 2, rowWidth + px * 0.7, line, px * 0.18);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (style.outline > 0) {
      ctx.lineWidth = (style.outline / 100) * px * 2;
      ctx.strokeStyle = style.outlineColor;
      for (const word of words) ctx.strokeText(word.text, left + word.x, y);
    }
    for (const word of words) {
      const lit = style.highlight === 'word' ? time >= word.start && time < word.end : style.highlight === 'fill' && time >= word.start;
      ctx.fillStyle = lit ? style.active : (caption.color ?? style.color);
      ctx.fillText(word.text, left + word.x, y);
    }
  });
  ctx.restore();
}

const seconds = (stamp) => stamp.replace(',', '.').split(':').reduce((sum, part) => sum * 60 + Number(part), 0);

/** Segments from an SRT or WebVTT file. */
export function parseSubtitles(source) {
  const out = [];
  for (const block of source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((line) => line.includes('-->'));
    if (at < 0) continue;
    const [start, end] = lines[at].split('-->').map((part) => seconds(part.trim().split(/\s+/)[0]));
    const text = lines.slice(at + 1).join(' ').replace(/<[^>]+>|\{\\[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    if (text && end > start) out.push({ text, start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}
