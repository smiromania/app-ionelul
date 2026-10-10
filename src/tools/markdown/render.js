/** Markdown to safe HTML. The preview shows user-typed (or pasted) text, so the result is always sanitized. */
import DOMPurify from 'dompurify';
import { marked } from 'marked';

let hooked = false;

export function toHtml(markdown) {
  if (!hooked) {
    // Links in the preview must never navigate away from the tool.
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A' && node.getAttribute('href')) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    });
    hooked = true;
  }
  return DOMPurify.sanitize(marked.parse(markdown, { gfm: true, async: false }));
}

const STYLE = `body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1b1f23}
pre,code{font-family:ui-monospace,Menlo,Consolas,monospace}pre{background:#f4f5f7;padding:12px;border-radius:6px;overflow:auto}
code{background:#f4f5f7;padding:.1em .3em;border-radius:4px}pre code{padding:0;background:none}
blockquote{margin:0;padding-left:1rem;border-left:4px solid #d0d7de;color:#57606a}
table{border-collapse:collapse}td,th{border:1px solid #d0d7de;padding:6px 12px}img{max-width:100%}`;

export function htmlDocument(title, body) {
  const safe = title.replace(/[<>&"]/g, '');
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${safe}</title>\n<style>${STYLE}</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}

/** Text of the first heading, for the downloaded file's title. */
export function firstHeading(markdown) {
  return markdown.match(/^#{1,6}\s+(.+)$/m)?.[1].trim() ?? 'Document';
}

/**
 * Toolbar edits. Each takes the text and the selection and returns the new
 * text and selection.
 */
export function wrap(text, start, end, before, after, placeholder) {
  const selected = text.slice(start, end) || placeholder;
  const next = text.slice(0, start) + before + selected + after + text.slice(end);
  return { text: next, start: start + before.length, end: start + before.length + selected.length };
}

/** Puts `prefix` at the start of every selected line; a function builds it from the line number (1, 2, 3...). */
export function prefixLines(text, start, end, prefix) {
  // lastIndexOf clamps -1 to 0, so a leading "\n" would be taken as the previous line's end.
  const from = start > 0 ? text.lastIndexOf('\n', start - 1) + 1 : 0;
  const lineEnd = text.indexOf('\n', end);
  const to = lineEnd === -1 ? text.length : lineEnd;
  const lines = text.slice(from, to).split('\n');
  const made = lines.map((line, i) => (typeof prefix === 'function' ? prefix(i + 1) : prefix) + line);
  const block = made.join('\n');
  return { text: text.slice(0, from) + block + text.slice(to), start: from, end: from + block.length };
}

export function insertBlock(text, start, end, block) {
  const before = text.slice(0, start);
  const lead = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
  const next = before + lead + block + '\n' + text.slice(end);
  const at = before.length + lead.length;
  return { text: next, start: at, end: at + block.length };
}
