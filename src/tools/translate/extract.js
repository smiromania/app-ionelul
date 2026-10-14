/**
 * Plain text out of the files people bring to translate or summarise:
 * PDF (its text layer, lines joined back into paragraphs), Word .docx
 * (paragraphs as lines) and any text file.
 */
import { readTextFile } from '../files';

export const DOCUMENT_ACCEPT = '.pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.txt,.md,.srt,.vtt,.csv,.html,.htm,text/*';

/** Lines of a PDF page joined into paragraphs: a line that doesn't end a sentence runs on. */
function joinLines(lines) {
  let out = '';
  for (const line of lines.map((l) => l.trim())) {
    if (!line) {
      out = out.replace(/ $/, '');
      if (!out.endsWith('\n\n') && out) out += '\n\n';
      continue;
    }
    if (out.endsWith('-') && /^\p{Ll}/u.test(line)) out = out.slice(0, -1) + line;
    else if (!out || out.endsWith('\n')) out += line;
    else out += (/[.!?:;…"”»)]$/.test(out) ? '\n' : ' ') + line;
  }
  return out;
}

async function pdfText(file) {
  const { closePdf, openPdf } = await import('../pdf/render');
  const doc = await openPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      const lines = [];
      let line = '';
      let lastY = null;
      for (const item of items) {
        const y = item.transform?.[5];
        // A big jump down the page with no line end in between still starts a new line.
        if (lastY !== null && y !== undefined && Math.abs(y - lastY) > (item.height || 10) * 1.8 && line) {
          lines.push(line);
          if (Math.abs(y - lastY) > (item.height || 10) * 2.5) lines.push('');
          line = '';
        }
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = '';
        }
        if (y !== undefined) lastY = y;
      }
      if (line) lines.push(line);
      pages.push(joinLines(lines));
      page.cleanup();
    }
    return pages.join('\n\n').trim();
  } finally {
    closePdf(doc);
  }
}

const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

async function docxText(file) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (entry) => entry.name === 'word/document.xml' });
  const xml = files['word/document.xml'];
  if (!xml) throw new Error('Not a Word document');
  const paragraphs = strFromU8(xml).match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
  return paragraphs
    .map((p) =>
      decode(
        p
          .replace(/<w:tab\/>/g, '\u0000\t\u0000')
          .replace(/<w:br\/>/g, '\u0000\n\u0000')
          .replace(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g, '\u0000$1\u0000')
          .split('\u0000')
          .filter((_, i) => i % 2 === 1)
          .join(''),
      ),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The text of `file`, or throws if there is none (a scanned PDF has no text layer). */
export async function extractText(file) {
  const name = file.name.toLowerCase();
  let text;
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) text = await pdfText(file);
  else if (name.endsWith('.docx')) text = await docxText(file);
  else text = await readTextFile(file);
  if (!text.trim()) throw Object.assign(new Error('no text'), { code: 'empty' });
  return text;
}
