import { tools } from '../data/tools';
import useI18n from '../i18n/useI18n';
import ToolCard from './ToolCard';

/** Cross-category neighbours worth suggesting first; the rest comes from the tool's own category. */
const ALSO = {
  'background-remover': ['passport-photo', 'image-upscaler', 'video-background-remover'],
  'passport-photo': ['background-remover', 'image-resizer'],
  'blur-faces': ['image-metadata', 'background-remover'],
  'behaviour-analysis': ['blur-faces', 'video-to-gif', 'screen-recorder'],
  'watermark-remover': ['object-eraser', 'video-watermark-remover', 'photo-editor'],
  'object-eraser': ['watermark-remover', 'background-remover', 'photo-editor'],
  'photo-restorer': ['image-upscaler', 'object-eraser', 'document-scanner'],
  'image-upscaler': ['photo-restorer', 'background-remover', 'image-resizer'],
  'image-metadata': ['blur-faces', 'image-converter'],
  'alt-text-generator': ['image-compressor', 'image-metadata', 'translator'],
  'document-scanner': ['images-to-pdf', 'ocr', 'pdf-tools'],
  'images-to-pdf': ['pdf-tools', 'document-scanner', 'image-compressor'],
  'pdf-tools': ['images-to-pdf', 'ocr', 'document-scanner'],
  ocr: ['document-scanner', 'pdf-tools', 'speech-to-text'],
  'file-compressor': ['file-checksum', 'image-compressor', 'pdf-tools'],
  'e-factura': ['pdf-tools', 'ocr'],
  'document-anonymizer': ['pdf-tools', 'ocr', 'image-metadata', 'blur-faces'],
  'deadline-calculator': ['letter-generator', 'document-anonymizer', 'timestamp-converter'],
  'letter-generator': ['deadline-calculator', 'document-anonymizer', 'invoice-maker', 'pdf-tools'],
  'online-ide': ['regex-tester', 'text-diff', 'base64-encoder'],
  'regex-tester': ['regex-generator', 'online-ide', 'text-diff'],
  'regex-generator': ['regex-tester', 'online-ide', 'text-diff'],
  'qr-generator': ['qr-scanner', 'barcode-generator'],
  'qr-scanner': ['qr-generator', 'barcode-generator'],
  'barcode-generator': ['qr-scanner', 'qr-generator'],
  'speech-to-text': ['translator', 'word-counter', 'romanian-diacritics'],
  translator: ['ocr', 'pdf-tools', 'speech-to-text', 'word-counter'],
  'romanian-diacritics': ['word-counter', 'case-converter', 'speech-to-text'],
  'color-palette': ['color-converter', 'contrast-checker'],
  'image-watermark': ['image-resizer', 'image-compressor'],
  'photo-editor': ['image-resizer', 'background-remover', 'image-watermark'],
  'text-on-image': ['photo-editor', 'image-watermark', 'image-resizer'],
  'collage-maker': ['photo-editor', 'image-resizer', 'image-compressor'],
  'gif-maker': ['video-to-gif', 'image-resizer', 'image-compressor', 'collage-maker'],
  'invoice-maker': ['e-factura', 'pdf-tools', 'qr-generator'],
  'cv-maker': ['passport-photo', 'pdf-tools', 'markdown-editor'],
  'voice-recorder': ['speech-to-text', 'word-counter'],
  'screen-recorder': ['voice-recorder', 'speech-to-text', 'image-metadata'],
  'video-to-gif': ['gif-maker', 'video-frame-extractor', 'screen-recorder'],
  'video-frame-extractor': ['video-to-gif', 'image-upscaler', 'video-converter'],
  'video-background-remover': ['background-remover', 'video-converter', 'video-upscaler'],
  'video-watermark-remover': ['watermark-remover', 'video-background-remover', 'video-compressor'],
  'video-upscaler': ['image-upscaler', 'video-compressor', 'video-to-gif'],
  'video-converter': ['video-compressor', 'video-to-audio', 'video-to-gif'],
  'text-to-speech': ['speech-to-text', 'word-counter', 'voice-recorder'],
  'logo-maker': ['text-on-image', 'image-resizer', 'background-remover'],
  'pptx-to-pdf': ['pdf-tools', 'images-to-pdf', 'ocr'],
  'pdf-to-excel': ['pdf-tools', 'ocr', 'office-to-pdf'],
  'salary-calculator': ['invoice-maker', 'e-factura', 'letter-generator', 'unit-converter'],
  'teleprompter': ['auto-subtitles', 'screen-recorder', 'voice-recorder', 'video-converter'],
  'pdf-compare': ['pdf-tools', 'text-diff', 'ocr', 'document-anonymizer'],
  'text-behind-image': ['text-on-image', 'background-remover', 'photo-to-3d', 'photo-editor'],
  'auto-subtitles': ['speech-to-text', 'teleprompter', 'video-converter', 'translator'],
  'vocal-remover': ['video-to-audio', 'speech-to-text', 'voice-recorder', 'ai-voice-generator'],
  'photo-to-3d': ['text-behind-image', 'gif-maker', 'photo-restorer', 'image-upscaler'],
  'ai-voice-generator': ['text-to-speech', 'auto-subtitles', 'translator', 'vocal-remover'],
  'codec-lab': ['video-converter', 'video-frame-extractor', 'screen-recorder', 'auto-subtitles'],
  'car-diagnostics': ['unit-converter', 'qr-scanner', 'codec-lab', 'calorie-tracker'],
  'office-to-pdf': ['pdf-tools', 'pptx-to-pdf', 'images-to-pdf'],
};
const MAX = 4;

function relatedTo(id) {
  const self = tools.find((tool) => tool.id === id);
  const ids = [...(ALSO[id] ?? []), ...tools.filter((tool) => tool.category === self.category).map((tool) => tool.id)];
  return [...new Set(ids)]
    .filter((other) => other !== id)
    .map((other) => tools.find((tool) => tool.id === other && tool.version))
    .filter(Boolean)
    .slice(0, MAX);
}

/**
 * Links to related tools on every tool page: a path to the next task for
 * visitors, and internal links that help search engines crawl and understand
 * how the tools relate.
 *
 * Rendered in two places, and CSS shows one: `side`, a column next to the
 * tool on wide screens (App.jsx), and `inline`, under "How it works" on
 * phones and tablets (ToolFooter and the pages with their own footer).
 */
export default function RelatedTools({ id, placement = 'side' }) {
  const { t } = useI18n();
  const items = relatedTo(id);
  // A wide tool needs the whole row, so its related tools always sit below it.
  const wide = tools.some((tool) => tool.id === id && tool.wide);
  if (!items.length || (wide && placement === 'side')) return null;
  const headingId = `related-heading-${placement}`;
  const className =
    placement === 'side' ? 'tab-section tab-section--wide tool-related tool-related--side' : `tool-info tool-related tool-related--inline${wide ? ' tool-related--always' : ''}`;
  return (
    <section className={className} aria-labelledby={headingId}>
      <h2 id={headingId} className="section-heading">
        {t.seo.related}
      </h2>
      <ul className="tool-grid">
        {items.map((tool) => (
          <ToolCard key={tool.id} tool={tool} />
        ))}
      </ul>
    </section>
  );
}
