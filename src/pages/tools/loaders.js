/**
 * Code for each tool page, loaded on demand. Tool pages are split from the
 * main bundle so the home page and each tool load only what they use (Core
 * Web Vitals are a ranking factor, and phones feel it most).
 *
 * Prerendering still outputs the full page HTML: react-dom/static waits for
 * these imports. On the client, React keeps that HTML on screen until the
 * page's code arrives, then hydrates it.
 */
import { createElement } from 'react';
import { CRAFT_APPS } from '../../data/craftApps';

/** The Craft apps share one page, told which app it shows. */
const craft = (id) => () => import('./CraftApp.jsx').then(({ default: CraftApp }) => ({ default: () => createElement(CraftApp, { id }) }));

export const TOOL_PAGES = {
  'background-remover': () => import('./BackgroundRemover.jsx'),
  'document-scanner': () => import('./DocumentScanner.jsx'),
  'e-factura': () => import('./EFactura.jsx'),
  'image-compressor': () => import('./ImageCompressor.jsx'),
  'image-converter': () => import('./ImageConverter.jsx'),
  'image-resizer': () => import('./ImageResizer.jsx'),
  'image-metadata': () => import('./ImageMetadata.jsx'),
  'alt-text-generator': () => import('./AltTextGenerator.jsx'),
  'blur-faces': () => import('./BlurFaces.jsx'),
  'behaviour-analysis': () => import('./BehaviourAnalysis.jsx'),
  'watermark-remover': () => import('./WatermarkRemover.jsx'),
  'object-eraser': () => import('./ObjectEraser.jsx'),
  'passport-photo': () => import('./PassportPhoto.jsx'),
  'images-to-pdf': () => import('./ImagesToPdf.jsx'),
  'ocr': () => import('./OcrTool.jsx'),
  'document-anonymizer': () => import('./DocumentAnonymizer.jsx'),
  'deadline-calculator': () => import('./DeadlineCalculator.jsx'),
  'letter-generator': () => import('./LetterGenerator.jsx'),
  'pdf-tools': () => import('./PdfTools.jsx'),
  'qr-generator': () => import('./QrGenerator.jsx'),
  'qr-scanner': () => import('./QrScanner.jsx'),
  'barcode-generator': () => import('./BarcodeGenerator.jsx'),
  'base64-encoder': () => import('./Base64Encoder.jsx'),
  'regex-tester': () => import('./RegexTester.jsx'),
  'regex-generator': () => import('./RegexGenerator.jsx'),
  'online-ide': () => import('./OnlineIde.jsx'),
  'uuid-generator': () => import('./UuidGenerator.jsx'),
  'lorem-ipsum': () => import('./LoremIpsum.jsx'),
  'markdown-editor': () => import('./MarkdownEditor.jsx'),
  'timestamp-converter': () => import('./TimestampConverter.jsx'),
  'favicon-generator': () => import('./FaviconGenerator.jsx'),
  'image-to-svg': () => import('./ImageToSvg.jsx'),
  'video-upscaler': () => import('./VideoUpscaler.jsx'),
  'video-converter': () => import('./VideoConverter.jsx'),
  'video-compressor': () => import('./VideoCompressor.jsx'),
  'video-to-audio': () => import('./VideoToAudio.jsx'),
  'office-to-pdf': () => import('./OfficeToPdf.jsx'),
  'pdf-to-excel': () => import('./PdfToExcel.jsx'),
  'unit-converter': () => import('./UnitConverter.jsx'),
  'calorie-tracker': () => import('./CalorieTracker.jsx'),
  'word-counter': () => import('./WordCounter.jsx'),
  'case-converter': () => import('./CaseConverter.jsx'),
  'text-diff': () => import('./TextDiff.jsx'),
  translator: () => import('./Translator.jsx'),
  'romanian-diacritics': () => import('./Diacritics.jsx'),
  'password-generator': () => import('./PasswordGenerator.jsx'),
  'file-checksum': () => import('./FileChecksum.jsx'),
  'file-compressor': () => import('./FileCompressor.jsx'),
  'color-converter': () => import('./ColorConverter.jsx'),
  'contrast-checker': () => import('./ContrastChecker.jsx'),
  'color-palette': () => import('./ColorPalette.jsx'),
  'image-upscaler': () => import('./ImageUpscaler.jsx'),
  'photo-restorer': () => import('./PhotoRestorer.jsx'),
  'speech-to-text': () => import('./SpeechToText.jsx'),
  'pptx-to-pdf': () => import('./PptxToPdf.jsx'),
  'logo-maker': () => import('./LogoMaker.jsx'),
  'text-to-speech': () => import('./TextToSpeech.jsx'),
  'salary-calculator': () => import('./SalaryCalculator.jsx'),
  'teleprompter': () => import('./Teleprompter.jsx'),
  'pdf-compare': () => import('./PdfCompare.jsx'),
  'text-behind-image': () => import('./TextBehindImage.jsx'),
  'auto-subtitles': () => import('./AutoSubtitles.jsx'),
  'vocal-remover': () => import('./VocalRemover.jsx'),
  'photo-to-3d': () => import('./PhotoTo3d.jsx'),
  'ai-voice-generator': () => import('./AiVoice.jsx'),
  'codec-lab': () => import('./CodecLab.jsx'),
  'car-diagnostics': () => import('./CarDiagnostics.jsx'),
  'video-to-gif': () => import('./VideoToGif.jsx'),
  'video-frame-extractor': () => import('./VideoFrames.jsx'),
  'video-background-remover': () => import('./VideoBackgroundRemover.jsx'),
  'video-watermark-remover': () => import('./VideoWatermarkRemover.jsx'),
  'screen-recorder': () => import('./ScreenRecorder.jsx'),
  'voice-recorder': () => import('./VoiceRecorder.jsx'),
  'invoice-maker': () => import('./InvoiceMaker.jsx'),
  'cv-maker': () => import('./CvMaker.jsx'),
  'gif-maker': () => import('./GifMaker.jsx'),
  'collage-maker': () => import('./CollageMaker.jsx'),
  'text-on-image': () => import('./TextOnImage.jsx'),
  'photo-editor': () => import('./PhotoEditor.jsx'),
  'image-watermark': () => import('./ImageWatermark.jsx'),
  ...Object.fromEntries(CRAFT_APPS.map((app) => [app.id, craft(app.id)])),
};

const started = new Set();
/** Starts downloading a tool page's code (on hover or touch of its card), once. */
export function preloadTool(id) {
  if (started.has(id) || !TOOL_PAGES[id]) return;
  started.add(id);
  TOOL_PAGES[id]().catch(() => started.delete(id));
}
