/**
 * Copies the runtime files pdf.js fetches on demand into public/pdfjs/, so
 * they're served from this origin (CSP allows only 'self' for these):
 *   cmaps/          character maps for CJK and other non-embedded fonts
 *   standard_fonts/ the 14 standard PDF fonts, for files that don't embed them
 *   wasm/           JPEG 2000 / JBIG2 decoders and colour management
 *   iccs/           colour profiles
 * The scripting engine (quickjs) is skipped: the PDF tools never run PDF JS.
 *
 * Runs before `dev` and `build` (see package.json). public/pdfjs/ is
 * gitignored, so these always match the installed pdfjs-dist version.
 */
import { cp, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'node_modules', 'pdfjs-dist');
const DEST = join(ROOT, 'public', 'pdfjs');

await rm(DEST, { recursive: true, force: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(join(SRC, dir), join(DEST, dir), {
    recursive: true,
    filter: (path) => !/quickjs/i.test(path),
  });
}
await cp(join(SRC, 'LICENSE'), join(DEST, 'LICENSE'));
console.log('copied pdf.js assets to public/pdfjs/');
