/**
 * The tool catalogue. Names and descriptions are translated in
 * src/i18n/messages.js under `tools.<id>`; icons are mapped in
 * src/components/ToolIcon.jsx (react-icons can't load under plain Node,
 * which scripts/prerender.js runs in).
 *
 * `version` marks a tool as live: its card links to the page and shows the
 * version in place of "Soon". Bump it (semver) whenever the tool changes.
 * Tools without one render as "coming soon" with no link and stay out of the
 * routes and the sitemap, so search engines never index an empty placeholder.
 */
export const CATEGORIES = ['image', 'document', 'text', 'audio', 'utility'];

export const tools = [
  { id: 'background-remover', category: 'image', path: '/background-remover', version: '1.1.1' },
  { id: 'image-compressor', category: 'image', path: '/image-compressor', version: '1.0.0' },
  { id: 'image-resizer', category: 'image', path: '/image-resizer', version: '1.0.0' },
  { id: 'image-converter', category: 'image', path: '/image-converter', version: '1.0.0' },
  { id: 'passport-photo', category: 'image', path: '/passport-photo', version: '1.0.0' },
  { id: 'blur-faces', category: 'image', path: '/blur-faces', version: '1.1.0' },
  { id: 'image-metadata', category: 'image', path: '/image-metadata', version: '1.0.0' },
  { id: 'image-upscaler', category: 'image', path: '/image-upscaler', version: '1.0.0' },
  { id: 'ocr', category: 'document', path: '/ocr', version: '1.0.0' },
  { id: 'e-factura', category: 'document', path: '/e-factura', version: '1.0.0' },
  { id: 'document-scanner', category: 'document', path: '/document-scanner', version: '1.0.1' },
  { id: 'pdf-tools', category: 'document', path: '/pdf-tools', version: '1.2.0' },
  { id: 'images-to-pdf', category: 'document', path: '/images-to-pdf', version: '1.0.0' },
  { id: 'word-counter', category: 'text', path: '/word-counter', version: '1.0.0' },
  { id: 'case-converter', category: 'text', path: '/case-converter', version: '1.0.0' },
  { id: 'text-diff', category: 'text', path: '/text-diff', version: '1.0.0' },
  { id: 'romanian-diacritics', category: 'text', path: '/romanian-diacritics', version: '1.0.0' },
  { id: 'speech-to-text', category: 'audio', path: '/speech-to-text', version: '1.0.0' },
  { id: 'qr-generator', category: 'utility', path: '/qr-generator', version: '1.0.0' },
  { id: 'qr-scanner', category: 'utility', path: '/qr-scanner', version: '1.0.0' },
  { id: 'barcode-generator', category: 'utility', path: '/barcode-generator', version: '1.0.0' },
  { id: 'password-generator', category: 'utility', path: '/password-generator', version: '1.0.0' },
  { id: 'file-checksum', category: 'utility', path: '/file-checksum', version: '1.0.0' },
  { id: 'color-converter', category: 'utility', path: '/color-converter', version: '1.0.0' },
  { id: 'contrast-checker', category: 'utility', path: '/contrast-checker', version: '1.0.0' },
  { id: 'color-palette', category: 'utility', path: '/color-palette', version: '1.0.0' },
];
