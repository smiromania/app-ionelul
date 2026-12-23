/**
 * The tool catalogue. Names and descriptions are translated in
 * src/i18n/messages.js under `tools.<id>`; icons are mapped in
 * src/components/ToolIcon.jsx (react-icons can't load under plain Node,
 * which scripts/prerender.js runs in).
 *
 * `copy` is the tool's block in messages.js (how-to steps and FAQ), which the
 * SEO structured data reuses so search engines see the same text as people.
 *
 * `version` marks a tool as live: its card links to the page and shows the
 * version in place of "Soon". Bump it (semver) whenever the tool changes.
 * Tools without one render as "coming soon" with no link and stay out of the
 * routes and the sitemap, so search engines never index an empty placeholder.
 *
 * `wide` gives the tool the whole row on desktop: its related tools go below
 * it instead of in a column beside it.
 */
import { CRAFT_APPS } from './craftApps.js';

export const CATEGORIES = ['image', 'document', 'legal', 'text', 'audio', 'utility', 'design', 'motion', 'office', 'studio', 'cad'];

/** Shown first on the home page, in this order; they stay in their own category too. */
export const FEATURED = ['background-remover', 'document-scanner', 'ocr', 'pdf-tools', 'text-to-speech', 'behaviour-analysis'];

export const tools = [
  { id: 'background-remover', category: 'image', path: '/background-remover', version: '1.3.0', copy: 'bgRemover', wide: true },
  { id: 'image-compressor', category: 'image', path: '/image-compressor', version: '1.1.0', copy: 'imageCompressor' },
  { id: 'image-resizer', category: 'image', path: '/image-resizer', version: '1.2.0', copy: 'imageResizer' },
  { id: 'image-converter', category: 'image', path: '/image-converter', version: '1.1.0', copy: 'imageConverter' },
  { id: 'passport-photo', category: 'image', path: '/passport-photo', version: '1.1.1', copy: 'passport' },
  { id: 'watermark-remover', category: 'image', path: '/watermark-remover', version: '1.1.0', copy: 'watermarkRemover', wide: true },
  { id: 'object-eraser', category: 'image', path: '/object-eraser', version: '1.2.0', copy: 'objectEraser', wide: true },
  { id: 'blur-faces', category: 'image', path: '/blur-faces', version: '1.2.0', copy: 'blurFaces', wide: true },
  { id: 'image-metadata', category: 'image', path: '/image-metadata', version: '1.1.0', copy: 'metadata' },
  { id: 'alt-text-generator', category: 'image', path: '/alt-text-generator', version: '1.1.0', copy: 'altText', wide: true },
  { id: 'image-watermark', category: 'image', path: '/image-watermark', version: '1.1.0', copy: 'watermark' },
  { id: 'photo-editor', category: 'image', path: '/photo-editor', version: '1.2.0', copy: 'photoEditor', wide: true },
  { id: 'text-on-image', category: 'image', path: '/text-on-image', version: '1.1.0', copy: 'textOnImage', wide: true },
  { id: 'text-behind-image', category: 'image', path: '/text-behind-image', version: '1.0.0', copy: 'textBehind', wide: true },
  { id: 'photo-to-3d', category: 'image', path: '/photo-to-3d', version: '1.0.0', copy: 'photoTo3d', wide: true },
  { id: 'logo-maker', category: 'image', path: '/logo-maker', version: '1.0.0', copy: 'logoMaker' },
  { id: 'collage-maker', category: 'image', path: '/collage-maker', version: '1.1.0', copy: 'collage', wide: true },
  { id: 'gif-maker', category: 'image', path: '/gif-maker', version: '1.1.0', copy: 'gifMaker' },
  { id: 'image-upscaler', category: 'image', path: '/image-upscaler', version: '1.3.0', copy: 'upscaler', wide: true },
  { id: 'photo-restorer', category: 'image', path: '/photo-restorer', version: '1.1.0', copy: 'photoRestorer', wide: true },
  { id: 'ocr', category: 'document', path: '/ocr', version: '1.2.1', copy: 'ocrTool', wide: true },
  { id: 'e-factura', category: 'document', path: '/e-factura', version: '1.0.1', copy: 'efactura', wide: true },
  { id: 'document-anonymizer', category: 'legal', path: '/document-anonymizer', version: '1.0.0', copy: 'anonymizer', wide: true },
  { id: 'deadline-calculator', category: 'legal', path: '/deadline-calculator', version: '1.0.0', copy: 'deadlines', wide: true },
  { id: 'letter-generator', category: 'legal', path: '/letter-generator', version: '1.0.0', copy: 'letters', wide: true },
  { id: 'invoice-maker', category: 'document', path: '/invoice-maker', version: '1.1.0', copy: 'invoiceMaker', wide: true },
  { id: 'cv-maker', category: 'document', path: '/cv-maker', version: '1.1.1', copy: 'cvMaker', wide: true },
  { id: 'document-scanner', category: 'document', path: '/document-scanner', version: '1.4.0', copy: 'scanner', wide: true },
  { id: 'pdf-tools', category: 'document', path: '/pdf-tools', version: '1.3.0', copy: 'pdf', wide: true },
  { id: 'images-to-pdf', category: 'document', path: '/images-to-pdf', version: '1.1.0', copy: 'img2pdf', wide: true },
  { id: 'pptx-to-pdf', category: 'document', path: '/pptx-to-pdf', version: '1.0.0', copy: 'pptxToPdf' },
  { id: 'base64-encoder', category: 'text', path: '/base64-encoder', version: '1.0.0', copy: 'base64' },
  { id: 'regex-tester', category: 'text', path: '/regex-tester', version: '1.1.0', copy: 'regex' },
  { id: 'regex-generator', category: 'text', path: '/regex-generator', version: '1.0.0', copy: 'regexGen', wide: true },
  { id: 'online-ide', category: 'text', path: '/online-ide', version: '1.0.2', copy: 'ide', wide: true },
  { id: 'uuid-generator', category: 'text', path: '/uuid-generator', version: '1.0.0', copy: 'uuid' },
  { id: 'lorem-ipsum', category: 'text', path: '/lorem-ipsum', version: '1.0.0', copy: 'lorem' },
  { id: 'markdown-editor', category: 'text', path: '/markdown-editor', version: '1.0.2', copy: 'markdown', wide: true },
  { id: 'timestamp-converter', category: 'utility', path: '/timestamp-converter', version: '1.0.0', copy: 'timestamp' },
  { id: 'favicon-generator', category: 'image', path: '/favicon-generator', version: '1.1.0', copy: 'favicon' },
  { id: 'image-to-svg', category: 'image', path: '/image-to-svg', version: '1.1.0', copy: 'svg', wide: true },
  { id: 'video-upscaler', category: 'utility', path: '/video-upscaler', version: '1.0.1', copy: 'videoUpscaler', wide: true },
  { id: 'video-converter', category: 'utility', path: '/video-converter', version: '1.0.1', copy: 'videoConverter' },
  { id: 'video-compressor', category: 'utility', path: '/video-compressor', version: '1.0.1', copy: 'videoCompressor' },
  { id: 'video-to-audio', category: 'audio', path: '/video-to-audio', version: '1.0.1', copy: 'videoToAudio' },
  { id: 'pdf-compare', category: 'document', path: '/pdf-compare', version: '1.0.0', copy: 'pdfCompare', wide: true },
  { id: 'office-to-pdf', category: 'document', path: '/office-to-pdf', version: '1.0.0', copy: 'officeToPdf' },
  { id: 'pdf-to-excel', category: 'document', path: '/pdf-to-excel', version: '1.0.0', copy: 'pdfToExcel' },
  { id: 'unit-converter', category: 'utility', path: '/unit-converter', version: '1.0.0', copy: 'unitConverter' },
  { id: 'calorie-tracker', category: 'utility', path: '/calorie-tracker', version: '1.0.0', copy: 'calorieTracker', wide: true },
  { id: 'word-counter', category: 'text', path: '/word-counter', version: '1.0.0', copy: 'wordCounter' },
  { id: 'case-converter', category: 'text', path: '/case-converter', version: '1.0.0', copy: 'caseConverter' },
  { id: 'text-diff', category: 'text', path: '/text-diff', version: '1.0.1', copy: 'textDiff', wide: true },
  { id: 'translator', category: 'text', path: '/translator', version: '1.0.1', copy: 'translator', wide: true },
  { id: 'romanian-diacritics', category: 'text', path: '/romanian-diacritics', version: '1.0.0', copy: 'diacritics' },
  { id: 'speech-to-text', category: 'audio', path: '/speech-to-text', version: '1.2.1', copy: 'speech' },
  { id: 'vocal-remover', category: 'audio', path: '/vocal-remover', version: '1.0.0', copy: 'vocalRemover', wide: true },
  { id: 'voice-recorder', category: 'audio', path: '/voice-recorder', version: '1.1.0', copy: 'voiceRecorder' },
  { id: 'text-to-speech', category: 'audio', path: '/text-to-speech', version: '1.0.0', copy: 'textToSpeech' },
  { id: 'salary-calculator', category: 'utility', path: '/salary-calculator', version: '1.0.0', copy: 'salary', wide: true },
  { id: 'ai-voice-generator', category: 'audio', path: '/ai-voice-generator', version: '1.0.0', copy: 'aiVoice', wide: true },
  { id: 'qr-generator', category: 'utility', path: '/qr-generator', version: '1.1.0', copy: 'qr' },
  { id: 'qr-scanner', category: 'utility', path: '/qr-scanner', version: '1.1.0', copy: 'codeScanner' },
  { id: 'barcode-generator', category: 'utility', path: '/barcode-generator', version: '1.1.0', copy: 'barcode' },
  { id: 'password-generator', category: 'utility', path: '/password-generator', version: '1.0.0', copy: 'password' },
  { id: 'file-checksum', category: 'utility', path: '/file-checksum', version: '1.0.0', copy: 'checksum' },
  { id: 'file-compressor', category: 'utility', path: '/file-compressor', version: '1.0.0', copy: 'archive' },
  { id: 'color-converter', category: 'utility', path: '/color-converter', version: '1.0.1', copy: 'colorConverter' },
  { id: 'contrast-checker', category: 'utility', path: '/contrast-checker', version: '1.0.1', copy: 'contrastChecker' },
  { id: 'color-palette', category: 'utility', path: '/color-palette', version: '1.2.0', copy: 'colorPalette' },
  { id: 'screen-recorder', category: 'utility', path: '/screen-recorder', version: '1.0.0', copy: 'screenRecorder' },
  { id: 'teleprompter', category: 'utility', path: '/teleprompter', version: '1.0.0', copy: 'teleprompter', wide: true },
  { id: 'auto-subtitles', category: 'utility', path: '/auto-subtitles', version: '1.1.0', copy: 'autoSubtitles', wide: true },
  { id: 'codec-lab', category: 'utility', path: '/codec-lab', version: '1.0.0', copy: 'codecLab', wide: true },
  { id: 'car-diagnostics', category: 'utility', path: '/car-diagnostics', version: '1.0.0', copy: 'obd', wide: true },
  { id: 'video-to-gif', category: 'utility', path: '/video-to-gif', version: '1.0.1', copy: 'videoToGif' },
  { id: 'video-frame-extractor', category: 'utility', path: '/video-frame-extractor', version: '1.0.1', copy: 'videoFrames', wide: true },
  { id: 'video-background-remover', category: 'utility', path: '/video-background-remover', version: '1.1.2', copy: 'videoBgRemover', wide: true },
  { id: 'video-watermark-remover', category: 'utility', path: '/video-watermark-remover', version: '1.2.1', copy: 'videoWatermarkRemover', wide: true },
  { id: 'behaviour-analysis', category: 'utility', path: '/behaviour-analysis', version: '1.0.2', copy: 'behaviourAnalysis', wide: true },
  // The Craft apps (src/data/craftApps.js): their version is the release they run.
  ...CRAFT_APPS.map((app) => ({ id: app.id, category: app.category, path: `/${app.id}`, version: app.version, copy: app.id, wide: true, craft: true })),
];
