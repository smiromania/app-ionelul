/** IBM Plex Sans for converted documents: covers Latin, Romanian and Cyrillic. Other scripts fall back to "?". */
import fontkit from '@pdf-lib/fontkit';
import boldUrl from '../../assets/fonts/IBMPlexSans-Bold.ttf?url';
import regularUrl from '../../assets/fonts/IBMPlexSans-Regular.ttf?url';

let fontBytes = null;
const loadFonts = () => (fontBytes ??= Promise.all([regularUrl, boldUrl].map((url) => fetch(url).then((r) => r.arrayBuffer()))));

function cleaner(font) {
  const known = new Set(font.getCharacterSet());
  const SPACES = new Set([0xa0, 0x2007, 0x202f]);
  const dropped = (code) => code < 9 || (code > 10 && code < 32) || (code >= 0x200b && code <= 0x200f) || code === 0xfeff || code === 0xfe0f;
  return (text) =>
    [...text]
      .map((char) => (SPACES.has(char.codePointAt(0)) ? ' ' : char))
      .filter((char) => !dropped(char.codePointAt(0)))
      .map((char) => (char === '\n' || char === '\t' || known.has(char.codePointAt(0)) ? char : '?'))
      .join('');
}

/** Registers the fonts on `doc` and returns { regular, bold, clean }. */
export async function embedFonts(doc) {
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await loadFonts();
  const regular = await doc.embedFont(regularBytes, { subset: false });
  const bold = await doc.embedFont(boldBytes, { subset: false });
  return { regular, bold, clean: cleaner(regular) };
}

export const toRgbParts = (hex) => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
