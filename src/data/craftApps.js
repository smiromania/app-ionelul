/**
 * The Craft apps (github.com/storytold, MIT or Apache-2.0, by the ArtCraft team)
 * embedded as tools. Each release's web build is unpacked into
 * public/craft/<id>/ by scripts/fetch-craft-apps.js and runs in an iframe on
 * the tool's page.
 *
 * `mb`: the first download, as the page tells people before they start it.
 * `formats`: file types, the same in every language.
 * `query`: added to the iframe URL (EffectCraft's `nosw` skips its own
 * service worker, which would precache the whole app under /craft/).
 */
export const CRAFT_APPS = [
  { id: 'photocraft', name: 'PhotoCraft', category: 'design', version: '0.24.6', mb: 35, formats: 'PSD, PSB, TIFF, Krita, GIMP XCF, OpenRaster, PNG, JPEG, WebP, GIF, HEIC, OpenEXR, HDR, SVG' },
  { id: 'lightcraft', name: 'LightCraft', category: 'design', version: '0.23.0', mb: 80, formats: 'RAW (Canon, Nikon, Sony, Fujifilm, Panasonic, Pentax, Olympus, DNG), JPEG, PNG, TIFF, WebP' },
  { id: 'vectorcraft', name: 'VectorCraft', category: 'design', version: '0.25.3', mb: 74, formats: 'SVG, SVGZ, PDF, AI (PDF-compatible), EPS, PNG, JPEG, WebP' },
  { id: 'figcraft', name: 'FigCraft', category: 'design', version: '0.20.0', mb: 13, formats: '.figcraft, .fig, SVG, PNG, JPEG, WebP, PDF, HTML prototype, CSS / React / SwiftUI / Flutter code' },
  { id: 'designcraft', name: 'DesignCraft', category: 'design', version: '0.22.0', mb: 32, formats: 'IDML, INDD (import), PDF, PDF/X, PNG, PPTX' },
  { id: 'filmcraft', name: 'FilmCraft', category: 'motion', version: '0.21.1', mb: 23, formats: 'MP4, MOV, WebM, MKV, MXF, AVCHD, GIF, PNG sequences, WAV, AIFF, MP3, AAC, SRT, WebVTT, FCP XML, OpenTimelineIO, EDL' },
  { id: 'effectcraft', name: 'EffectCraft', category: 'motion', version: '0.26.0', mb: 28, formats: 'Lottie, MP4, WebM, GIF, PNG sequences, WAV' },
  { id: 'materialcraft', name: 'MaterialCraft', category: 'motion', version: '0.5.0', mb: 30, formats: 'SBS, MCMAT, PNG, JPEG, TGA, EXR, HDR' },
  { id: 'texturecraft', name: 'TextureCraft', category: 'motion', version: '0.7.3', mb: 12, formats: 'glTF/GLB, FBX, OBJ, USD, STL, PLY in; PNG, JPEG, TGA, TIFF, EXR textures and OBJ, GLB, USD out' },
  { id: 'wordcraft', name: 'WordCraft', category: 'office', version: '0.21.0', mb: 44, formats: 'DOCX, ODT, RTF, Markdown, HTML, PDF' },
  { id: 'gridcraft', name: 'GridCraft', category: 'office', version: '0.20.0', mb: 14, formats: 'XLSX, ODS, CSV, TSV, JSON, HTML, PDF' },
  { id: 'deckcraft', name: 'DeckCraft', category: 'office', version: '0.20.0', mb: 14, formats: 'PPTX, PPT (import), PDF, PNG' },
  { id: 'pdfcraft', name: 'PdfCraft', category: 'office', version: '0.23.2', mb: 49, formats: 'PDF (read, edit, annotate, forms, OCR), PNG, JPEG, TIFF' },
  { id: 'soundcraft', name: 'SoundCraft', category: 'studio', version: '0.21.0', mb: 12, formats: 'WAV, FLAC, AIFF, MP3, OGG, MIDI' },
  { id: 'cadcraft', name: 'CADCraft', category: 'cad', version: '0.21.0', mb: 18, formats: 'DWG, DXF, DWT, SVG, PNG, PDF' },
];

export const CRAFT_BY_ID = Object.fromEntries(CRAFT_APPS.map((app) => [app.id, app]));

export const craftRepo = (app) => `https://github.com/storytold/${app.id}`;
// index.html spelled out: Vite's dev server does not serve public/ directory indexes (Cloudflare redirects it to the folder).
export const craftSrc = (app) => `/craft/${app.id}/index.html${app.query ?? ''}`;

/** "How it works" and FAQ for an app's page and its structured data, from the locale's shared templates. */
export function craftCopy(t, id) {
  const app = CRAFT_BY_ID[id];
  const own = t.craftApps[id];
  const fill = (text) => text.replaceAll('{name}', app.name).replaceAll('{mb}', app.mb).replaceAll('{formats}', app.formats);
  const step = (item) => ({ title: fill(item.title), text: fill(item.text) });
  return {
    lead: own.lead,
    how: [step(t.craft.how.open), { title: own.doTitle, text: own.doText }, step(t.craft.how.save)],
    faq: t.craft.faq.map((item) => ({ q: fill(item.q), a: fill(item.a) })),
  };
}
