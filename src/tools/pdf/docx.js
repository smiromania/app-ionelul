/**
 * Minimal .docx writer (Office Open XML): paragraphs with headings, bold /
 * italic runs and font sizes, page breaks, and full-page images. Enough for
 * PDF -> Word without a 400 kB library; zipped with fflate.
 *
 * Block model:
 *   { type: 'paragraph', style?: 'Heading1'|'Heading2', align?: 'center'|'right',
 *     runs: [{ text, bold?, italic?, size? (pt) }] }
 *   { type: 'image', bytes: Uint8Array (PNG/JPEG), ext: 'png'|'jpeg', width, height (pt) }
 *   { type: 'pageBreak' }
 */
import { zipSync, strToU8 } from 'fflate';

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
};

/** 1 pt = 20 twips (page geometry) = 12700 EMU (drawings). */
const TWIPS = 20;
const EMU = 12700;

/** XML 1.0 forbids most control characters, which PDF text can contain. */
const escapeXml = (text) =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

function runXml({ text, bold, italic, size }) {
  const props = [bold && '<w:b/>', italic && '<w:i/>', size && `<w:sz w:val="${Math.round(size * 2)}"/>`]
    .filter(Boolean)
    .join('');
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function paragraphXml(block) {
  const props = [block.style && `<w:pStyle w:val="${block.style}"/>`, block.align && `<w:jc w:val="${block.align}"/>`]
    .filter(Boolean)
    .join('');
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${block.runs.map(runXml).join('')}</w:p>`;
}

function imageXml(relId, id, width, height) {
  const cx = Math.round(width * EMU);
  const cy = Math.round(height * EMU);
  return (
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing>` +
    `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${id}" name="Page ${id}"/><a:graphic><a:graphicData uri="${NS.pic}">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="page-${id}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  );
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS.w}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
</w:styles>`;

/**
 * @param {Array<object>} blocks  See the block model above.
 * @param {object} page   { width, height, margin } in points.
 * @param {object} [meta] { title }
 * @returns {Uint8Array} .docx bytes
 */
export function buildDocx(blocks, page, meta = {}) {
  const media = {};
  const rels = [];
  let imageCount = 0;

  const body = blocks
    .map((block) => {
      if (block.type === 'pageBreak') return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (block.type === 'image') {
        imageCount++;
        const relId = `rIdImg${imageCount}`;
        const name = `image${imageCount}.${block.ext === 'jpeg' ? 'jpeg' : 'png'}`;
        media[`word/media/${name}`] = block.bytes;
        rels.push(
          `<Relationship Id="${relId}" Type="${NS.r}/image" Target="media/${name}"/>`,
        );
        return imageXml(relId, imageCount, block.width, block.height);
      }
      return paragraphXml(block);
    })
    .join('');

  const m = Math.round(page.margin * TWIPS);
  const sectPr =
    `<w:sectPr><w:pgSz w:w="${Math.round(page.width * TWIPS)}" w:h="${Math.round(page.height * TWIPS)}"` +
    `${page.width > page.height ? ' w:orient="landscape"' : ''}/>` +
    `<w:pgMar w:top="${m}" w:right="${m}" w:bottom="${m}" w:left="${m}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;

  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}">` +
    `<w:body>${body || '<w:p/>'}${sectPr}</w:body></w:document>`;

  const files = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Default Extension="png" ContentType="image/png"/>` +
        `<Default Extension="jpeg" ContentType="image/jpeg"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
        `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
        `</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${NS.r}/officeDocument" Target="word/document.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
        `</Relationships>`,
    ),
    'docProps/core.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
        `xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escapeXml(meta.title ?? '')}</dc:title>` +
        `<dc:creator>app.ionelul.com</dc:creator></cp:coreProperties>`,
    ),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(STYLES),
    'word/_rels/document.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rIdStyles" Type="${NS.r}/styles" Target="styles.xml"/>${rels.join('')}</Relationships>`,
    ),
    ...media,
  };

  return zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, [data, { level: 6 }]])));
}
