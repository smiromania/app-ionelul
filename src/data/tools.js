/**
 * The tool catalogue. Names and descriptions are translated in
 * src/i18n/messages.js under `tools.<id>`; icons are mapped in
 * src/components/ToolIcon.jsx (react-icons can't load under plain Node,
 * which scripts/prerender.js runs in).
 *
 * `live: false` renders the card as "coming soon" with no link and keeps the
 * path out of the routes and the sitemap, so search engines never index an
 * empty placeholder page. Flip it once the tool's page exists.
 */
export const CATEGORIES = ['image', 'document', 'utility'];

export const tools = [
  { id: 'background-remover', category: 'image', path: '/background-remover', live: false },
  { id: 'image-compressor', category: 'image', path: '/image-compressor', live: false },
  { id: 'image-resizer', category: 'image', path: '/image-resizer', live: false },
  { id: 'image-converter', category: 'image', path: '/image-converter', live: false },
  { id: 'ocr', category: 'document', path: '/ocr', live: false },
  { id: 'document-scanner', category: 'document', path: '/document-scanner', live: false },
  { id: 'images-to-pdf', category: 'document', path: '/images-to-pdf', live: false },
  { id: 'qr-generator', category: 'utility', path: '/qr-generator', live: false },
];
