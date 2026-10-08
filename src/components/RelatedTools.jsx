import { tools } from '../data/tools';
import useI18n from '../i18n/useI18n';
import ToolCard from './ToolCard';

/** Cross-category neighbours worth suggesting first; the rest comes from the tool's own category. */
const ALSO = {
  'background-remover': ['passport-photo', 'image-upscaler'],
  'passport-photo': ['background-remover', 'image-resizer'],
  'blur-faces': ['image-metadata', 'background-remover'],
  'image-metadata': ['blur-faces', 'image-converter'],
  'document-scanner': ['images-to-pdf', 'ocr', 'pdf-tools'],
  'images-to-pdf': ['pdf-tools', 'document-scanner', 'image-compressor'],
  'pdf-tools': ['images-to-pdf', 'ocr', 'document-scanner'],
  ocr: ['document-scanner', 'pdf-tools', 'speech-to-text'],
  'e-factura': ['pdf-tools', 'ocr'],
  'qr-generator': ['qr-scanner', 'barcode-generator'],
  'qr-scanner': ['qr-generator', 'barcode-generator'],
  'barcode-generator': ['qr-scanner', 'qr-generator'],
  'speech-to-text': ['word-counter', 'romanian-diacritics'],
  'romanian-diacritics': ['word-counter', 'case-converter', 'speech-to-text'],
  'color-palette': ['color-converter', 'contrast-checker'],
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
 * Links to related tools at the end of every tool page: a path to the next
 * task for visitors, and internal links that help search engines crawl and
 * understand how the tools relate.
 */
export default function RelatedTools({ id }) {
  const { t } = useI18n();
  const items = relatedTo(id);
  if (!items.length) return null;
  return (
    <section className="tab-section tab-section--wide tool-related" aria-labelledby="related-heading">
      <h2 id="related-heading" className="section-heading">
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
