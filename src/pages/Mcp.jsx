import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TbCheck, TbCopy } from 'react-icons/tb';
import { useIsNew } from '../data/newTools';
import { followSection } from '../hooks/followSection';
import useSeo from '../hooks/useSeo';
import useI18n from '../i18n/useI18n';
import { pageMeta } from '../seo/siteMeta';

const PACKAGE = 'app-ionelul-mcp';
const NPM_URL = `https://www.npmjs.com/package/${PACKAGE}`;

// @latest: npx otherwise keeps running the copy it cached first.
const CLAUDE_CODE = `claude mcp add ionelul -- npx -y ${PACKAGE}@latest`;
const CONFIG = JSON.stringify({ mcpServers: { ionelul: { command: 'npx', args: ['-y', `${PACKAGE}@latest`] } } }, null, 2);

/** Server tools (see mcp/src/tools) and the web tool each one mirrors. */
const TOOLS = [
  { key: 'pdfInfo', names: ['pdf_info'], tool: 'pdf-tools' },
  { key: 'pdfMerge', names: ['pdf_merge'], tool: 'pdf-tools' },
  { key: 'pdfSplit', names: ['pdf_split'], tool: 'pdf-tools' },
  { key: 'pdfOrganize', names: ['pdf_organize'], tool: 'pdf-tools' },
  { key: 'pdfEdit', names: ['pdf_edit'], tool: 'pdf-tools' },
  { key: 'pdfSign', names: ['pdf_sign'], tool: 'pdf-tools' },
  { key: 'pdfForms', names: ['pdf_form_read', 'pdf_form_fill'], tool: 'pdf-tools' },
  { key: 'pdfToWord', names: ['pdf_to_word'], tool: 'pdf-tools' },
  { key: 'pdfToExcel', names: ['pdf_to_excel'], tool: 'pdf-to-excel' },
  { key: 'pdfCompare', names: ['pdf_compare'], tool: 'pdf-compare' },
  { key: 'officeToPdf', names: ['office_to_pdf'], tool: 'office-to-pdf' },
  { key: 'anonymize', names: ['document_anonymize'], tool: 'document-anonymizer' },
  { key: 'deadline', names: ['legal_deadline'], tool: 'deadline-calculator' },
  { key: 'letter', names: ['legal_letter'], tool: 'letter-generator' },
  { key: 'imagesToPdf', names: ['images_to_pdf'], tool: 'images-to-pdf' },
  { key: 'efactura', names: ['efactura_read', 'efactura_to_pdf'], tool: 'e-factura' },
  { key: 'invoice', names: ['invoice_to_pdf'], tool: 'invoice-maker' },
  { key: 'salary', names: ['romanian_salary', 'romanian_business_tax'], tool: 'salary-calculator' },
  { key: 'cv', names: ['cv_to_pdf'], tool: 'cv-maker' },
  { key: 'ocr', names: ['ocr_image'], tool: 'ocr' },
  { key: 'imageConvert', names: ['image_convert'], tool: 'image-converter' },
  { key: 'imageToSvg', names: ['image_to_svg'], tool: 'image-to-svg' },
  { key: 'metadata', names: ['image_metadata_read', 'image_strip_metadata'], tool: 'image-metadata' },
  { key: 'palette', names: ['image_palette'], tool: 'color-palette' },
  { key: 'favicon', names: ['favicon_create'], tool: 'favicon-generator' },
  { key: 'logo', names: ['logo_create'], tool: 'logo-maker' },
  { key: 'gif', names: ['gif_create'], tool: 'gif-maker' },
  { key: 'videoConvert', names: ['video_convert'], tool: 'video-converter' },
  { key: 'videoToGif', names: ['video_to_gif'], tool: 'video-to-gif' },
  { key: 'imageUpscale', names: ['image_upscale'], tool: 'image-upscaler' },
  { key: 'imageBackground', names: ['image_remove_background'], tool: 'background-remover' },
  { key: 'videoUpscale', names: ['video_upscale'], tool: 'video-upscaler' },
  { key: 'videoFrames', names: ['video_frames'], tool: 'video-frame-extractor' },
  { key: 'videoBackground', names: ['video_remove_background'], tool: 'video-background-remover' },
  { key: 'videoWatermark', names: ['video_remove_watermark'], tool: 'video-watermark-remover' },
  { key: 'audioDenoise', names: ['audio_denoise'], tool: 'voice-recorder' },
  { key: 'speech', names: ['speech_to_text'], tool: 'speech-to-text' },
  { key: 'voice', names: ['text_to_speech'], tool: 'ai-voice-generator' },
  { key: 'stems', names: ['audio_separate'], tool: 'vocal-remover' },
  { key: 'qr', names: ['qr_create'], tool: 'qr-generator' },
  { key: 'barcode', names: ['barcode_create'], tool: 'barcode-generator' },
  { key: 'codeRead', names: ['code_read'], tool: 'qr-scanner' },
  { key: 'diacritics', names: ['romanian_diacritics'], tool: 'romanian-diacritics' },
  { key: 'textStats', names: ['text_stats'], tool: 'word-counter' },
  { key: 'textCase', names: ['text_case'], tool: 'case-converter' },
  { key: 'textDiff', names: ['text_diff'], tool: 'text-diff' },
  { key: 'markdown', names: ['markdown_to_html'], tool: 'markdown-editor' },
  { key: 'regex', names: ['regex_test'], tool: 'regex-tester' },
  { key: 'regexGenerate', names: ['regex_generate'], tool: 'regex-generator' },
  { key: 'summarize', names: ['text_summarize'], tool: 'translator' },
  { key: 'translate', names: ['translate'], tool: 'translator' },
  { key: 'base64', names: ['base64'], tool: 'base64-encoder' },
  { key: 'password', names: ['password_generate'], tool: 'password-generator' },
  { key: 'uuid', names: ['uuid'], tool: 'uuid-generator' },
  { key: 'lorem', names: ['lorem_ipsum'], tool: 'lorem-ipsum' },
  { key: 'units', names: ['unit_convert'], tool: 'unit-converter' },
  { key: 'currency', names: ['currency_convert'], tool: 'unit-converter' },
  { key: 'nutrition', names: ['nutrition_targets', 'food_search', 'meal_nutrition', 'food_barcode', 'recipe_suggest'], tool: 'calorie-tracker' },
  { key: 'timestamp', names: ['timestamp_convert'], tool: 'timestamp-converter' },
  { key: 'color', names: ['color_convert'], tool: 'color-converter' },
  { key: 'checksum', names: ['file_checksum'], tool: 'file-checksum' },
  { key: 'archive', names: ['archive_create', 'archive_extract'], tool: 'file-compressor' },
  // Not one web tool but fourteen: the link goes to their first category on the home page.
  { key: 'craft', names: ['craft_apps', 'craft_tools', 'craft_call'], tool: 'photocraft', section: 'category-design' },
];

function CodeBlock({ code, label, copyLabel, copiedLabel }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the text is still selectable.
    }
  }

  return (
    <div className="mcp-code">
      <pre aria-label={label}>
        <code>{code}</code>
      </pre>
      <button type="button" className="mcp-code__copy" onClick={copy} aria-live="polite">
        {copied ? <TbCheck aria-hidden="true" /> : <TbCopy aria-hidden="true" />}
        {copied ? copiedLabel : copyLabel}
      </button>
    </div>
  );
}

function McpTool({ item }) {
  const { t, to } = useI18n();
  const s = t.mcp;
  const fresh = useIsNew(item.tool);
  return (
    <li className={fresh ? 'mcp-tools__item--new' : undefined}>
      {fresh && <span className="tool-card__new">{t.home.new}</span>}
      <div className="mcp-tools__names">
        {item.names.map((name) => (
          <code key={name}>{name}</code>
        ))}
      </div>
      <p>{s.tools[item.key]}</p>
      {item.section ? (
        <Link to={{ pathname: to('/'), hash: `#${item.section}` }} className="mcp-tools__web" onClick={() => followSection(item.section)}>
          {s.craftLink}
        </Link>
      ) : (
        <Link to={to(`/${item.tool}`)} className="mcp-tools__web">
          {t.tools[item.tool].name}
        </Link>
      )}
    </li>
  );
}

export default function Mcp() {
  const { locale, t } = useI18n();
  useSeo({ locale, ...pageMeta(locale, 'mcp'), basePath: '/mcp' });
  const s = t.mcp;
  const [before, after] = s.requires.split('{node}');

  return (
    <section className="tab-section">
      <h1>{s.heading}</h1>
      <p className="section-lead">{s.lead}</p>

      <section className="tool-info" aria-labelledby="mcp-install">
        <h2 id="mcp-install" className="section-heading">
          {s.installHeading}
        </h2>
        <p>
          {before}
          <a href="https://nodejs.org" target="_blank" rel="noreferrer">
            Node.js
          </a>
          {after}
        </p>
        <h3 className="mcp-client">{s.claudeCode.title}</h3>
        <p>{s.claudeCode.text}</p>
        <CodeBlock code={CLAUDE_CODE} label={s.claudeCode.title} copyLabel={s.copy} copiedLabel={s.copied} />
        <h3 className="mcp-client">{s.json.title}</h3>
        <p>{s.json.text}</p>
        <CodeBlock code={CONFIG} label={s.json.title} copyLabel={s.copy} copiedLabel={s.copied} />
        <p className="mcp-npm">
          <a href={NPM_URL} target="_blank" rel="noreferrer">
            {s.npm}
          </a>
        </p>
      </section>

      <section className="tool-info" aria-labelledby="mcp-tools">
        <h2 id="mcp-tools" className="section-heading">
          {s.toolsHeading}
        </h2>
        <ul className="mcp-tools">
          {TOOLS.map((item) => (
            <McpTool key={item.key} item={item} />
          ))}
        </ul>
      </section>

      <section className="tool-info" aria-labelledby="mcp-examples">
        <h2 id="mcp-examples" className="section-heading">
          {s.examplesHeading}
        </h2>
        <ul className="mcp-examples">
          {s.examples.map((example) => (
            <li key={example}>{example}</li>
          ))}
        </ul>
      </section>

      <section className="tool-info" aria-labelledby="mcp-faq">
        <h2 id="mcp-faq" className="section-heading">
          {t.tool.faqHeading}
        </h2>
        <div className="faq">
          {s.faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </section>
  );
}
