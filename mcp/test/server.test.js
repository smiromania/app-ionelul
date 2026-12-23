import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { gunzipSync, strToU8, unzipSync, zipSync } from 'fflate';
import { buildDocx } from '../../src/tools/pdf/docx.js';
import { buildXlsx } from '../../src/tools/pdf/sheets.js';
import { encodePng } from '../src/png.js';

const server = fileURLToPath(new URL('../dist/index.js', import.meta.url));
let client;
let dir;

const at = (name) => path.join(dir, name);
const call = async (name, args, options) => {
  const result = await client.callTool({ name, arguments: args }, undefined, options);
  return { text: result.content.map((c) => c.text).join('\n'), isError: !!result.isError };
};
/** For calls that download an AI model first. */
const DOWNLOADS = { timeout: 300_000 };
const pageCount = async (file, password) =>
  (await PDFDocument.load(await readFile(file), password ? { password } : {})).getPageCount();

async function textPdf(file, pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([595, 842]);
    lines.forEach((line, i) => {
      [].concat(line).forEach((cell, c) => page.drawText(String(cell), { x: 60 + c * 150, y: 780 - i * 20, size: 11, font }));
    });
  }
  await writeFile(file, await doc.save());
}

async function formPdf(file) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  form.createTextField('nume').addToPage(page, { x: 60, y: 700, width: 200, height: 24 });
  form.createCheckBox('acord').addToPage(page, { x: 60, y: 650, width: 16, height: 16 });
  await writeFile(file, await doc.save());
}

const EFACTURA = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>FCT 0042</cbc:ID>
  <cbc:IssueDate>2026-09-30</cbc:IssueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>RON</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyTaxScheme><cbc:CompanyID>RO123456</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme><cac:PartyLegalEntity><cbc:RegistrationName>Furnizor Ștefănescu SRL</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>Client SA</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal><cbc:TaxAmount currencyID="RON">21.00</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="RON">100.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="RON">21.00</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>21</cbc:Percent></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="RON">100.00</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="RON">100.00</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="RON">121.00</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="RON">PAYABLE</cbc:PayableAmount></cac:LegalMonetaryTotal>
  <cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="H87">2</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="RON">100.00</cbc:LineExtensionAmount><cac:Item><cbc:Name>Consultanță</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>21</cbc:Percent></cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount currencyID="RON">50.00</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
</Invoice>`;

function jpegWithMetadata() {
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const app1 = [0xff, 0xe1, 0, exif.length + 2, ...exif];
  const comment = [...Buffer.from('secret location')];
  const com = [0xff, 0xfe, 0, comment.length + 2, ...comment];
  const sos = [0xff, 0xda, 0, 4, 1, 2, 0x11, 0x22, 0x33, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...app1, ...com, ...sos]);
}

/** A JPEG with EXIF: camera make and model, and a GPS position of 44.5 N, 26 E. */
function jpegWithGps() {
  const tiff = (ifd0, gps) => {
    // Little-endian TIFF: header, IFD0 (Make, Model, GPS pointer), GPS IFD, then values.
    const buf = Buffer.alloc(200);
    buf.write('II', 0);
    buf.writeUInt16LE(42, 2);
    buf.writeUInt32LE(8, 4);
    let at = 8;
    let data = 120;
    const ifd = (list) => {
      buf.writeUInt16LE(list.length, at);
      at += 2;
      for (const [tag, type, count, value] of list) {
        buf.writeUInt16LE(tag, at);
        buf.writeUInt16LE(type, at + 2);
        buf.writeUInt32LE(count, at + 4);
        if (typeof value === 'number') buf.writeUInt32LE(value, at + 8);
        else {
          buf.writeUInt32LE(data, at + 8);
          value.copy(buf, data);
          data += value.length;
        }
        at += 12;
      }
      buf.writeUInt32LE(0, at);
      at += 4;
    };
    ifd(ifd0(() => at + 2 + 12 * 3 + 4));
    ifd(gps);
    return buf.subarray(0, data);
  };
  const ascii = (text) => Buffer.from(`${text}\0`);
  const rationals = (...pairs) => {
    const b = Buffer.alloc(pairs.length * 8);
    pairs.forEach(([n, d], i) => {
      b.writeUInt32LE(n, i * 8);
      b.writeUInt32LE(d, i * 8 + 4);
    });
    return b;
  };
  const body = tiff(
    (gpsOffset) => [
      [0x010f, 2, 6, ascii('Canon')],
      [0x0110, 2, 6, ascii('EOS R6')],
      [0x8825, 4, 1, gpsOffset()],
    ],
    [
      [0x0001, 2, 2, Buffer.from('N\0\0\0').readUInt32LE(0)],
      [0x0002, 5, 3, rationals([44, 1], [30, 1], [0, 1])],
      [0x0003, 2, 2, Buffer.from('E\0\0\0').readUInt32LE(0)],
      [0x0004, 5, 3, rationals([26, 1], [0, 1], [0, 1])],
    ],
  );
  const app1 = Buffer.concat([Buffer.from('Exif\0\0'), body]);
  const head = Buffer.from([0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 0xff]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), head, app1, Buffer.from([0xff, 0xda, 0, 4, 1, 2, 0x11, 0x22, 0x33, 0xff, 0xd9])]);
}

/** 2 s at 320 × 240: a scrolling test pattern under a static logo (white box x 236-304, y 14-44, black bar inside), with a tone. */
function watermarked(file) {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-vf', 'scroll=h=0.015:v=0.01,drawbox=x=236:y=14:w=68:h=30:color=white@1:t=fill,drawbox=x=246:y=22:w=48:h=14:color=black@1:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-y', file]);
}

/** The frame at 0.5 s of a 320 × 240 video, as RGBA. */
const frameAt = (file) => execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);

/** Share of the logo's inside that is pure white or pure black at 0.5 s. */
function logoShare(file) {
  const frame = frameAt(file);
  let flat = 0;
  let all = 0;
  for (let y = 18; y < 40; y++) {
    for (let x = 240; x < 300; x++) {
      const [r, g, b] = frame.subarray((y * 320 + x) * 4, (y * 320 + x) * 4 + 3);
      if ((r > 235 && g > 235 && b > 235) || (r < 25 && g < 25 && b < 25)) flat++;
      all++;
    }
  }
  return flat / all;
}

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ionelul-mcp-'));
  client = new Client({ name: 'test', version: '1.0.0' });
  // The LaTeX engine and OCR models come from the repo (not app.ionelul.com) and are cached in the temp folder.
  const env = {
    ...process.env,
    IONELUL_LATEX_ASSETS: fileURLToPath(new URL('../../public/latex/', import.meta.url)),
    IONELUL_TESSERACT_LANG: fileURLToPath(new URL('../../public/tesseract/lang', import.meta.url)),
    IONELUL_UPSCALE_MODELS: fileURLToPath(new URL('../../public/models/upscale/', import.meta.url)),
    XDG_CACHE_HOME: dir,
  };
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env, stderr: 'ignore' }));
});

after(async () => {
  await client?.close();
  await rm(dir, { recursive: true, force: true });
});

describe('server', () => {
  test('reports the package version', async () => {
    // Given
    const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

    // When
    const info = client.getServerVersion();

    // Then
    assert.equal(info.version, version);
  });

  test('server.json matches the npm package for the MCP registry', async () => {
    // Given
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

    // When
    const registry = JSON.parse(await readFile(new URL('../server.json', import.meta.url), 'utf8'));

    // Then
    assert.equal(registry.name, pkg.mcpName);
    assert.equal(registry.version, pkg.version);
    assert.deepEqual(registry.packages.map(({ identifier, version }) => [identifier, version]), [[pkg.name, pkg.version]]);
    assert.ok(registry.description.length <= 100, registry.description);
  });

  test('lists the tools', async () => {
    // When
    const { tools } = await client.listTools();

    // Then
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      'barcode_create', 'base64', 'code_read', 'color_convert', 'cv_to_pdf', 'document_anonymize', 'efactura_read', 'efactura_to_pdf',
      'favicon_create', 'file_checksum', 'gif_create', 'image_convert', 'image_metadata_read', 'image_palette',
      'image_strip_metadata', 'image_to_svg', 'images_to_pdf', 'invoice_to_pdf', 'legal_deadline', 'legal_letter', 'lorem_ipsum', 'markdown_to_html',
      'ocr_image', 'office_to_pdf', 'password_generate', 'pdf_edit', 'pdf_form_fill', 'pdf_form_read', 'pdf_info',
      'pdf_merge', 'pdf_organize', 'pdf_sign', 'pdf_split', 'pdf_to_excel', 'pdf_to_word', 'qr_create', 'regex_test',
      'romanian_diacritics', 'text_case', 'text_diff', 'text_stats', 'timestamp_convert', 'unit_convert', 'uuid',
      'video_convert', 'video_to_gif', 'image_upscale', 'video_upscale',
      'regex_generate', 'text_summarize', 'video_frames', 'video_remove_background', 'video_remove_watermark', 'audio_denoise',
      'currency_convert', 'logo_create', 'image_remove_background', 'speech_to_text', 'translate',
      'nutrition_targets', 'food_search', 'meal_nutrition', 'food_barcode', 'recipe_suggest',
      'archive_create', 'archive_extract',
      'romanian_salary', 'romanian_business_tax',
      'pdf_compare',
      'text_to_speech',
      'audio_separate',
      'craft_apps', 'craft_tools', 'craft_call',
    ].sort());
  });
});

describe('pdf', () => {
  test('pdf_merge joins the picked pages in order', async () => {
    // Given
    await textPdf(at('a.pdf'), [['A1'], ['A2'], ['A3']]);
    await textPdf(at('b.pdf'), [['B1'], ['B2']]);

    // When
    const result = await call('pdf_merge', { files: [{ file: at('a.pdf'), pages: '2-3' }, { file: at('b.pdf') }], output: at('merged.pdf') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(await pageCount(at('merged.pdf')), 4);
  });

  test('pdf_merge refuses to overwrite an existing file', async () => {
    // Given
    await textPdf(at('exists.pdf'), [['x']]);

    // When
    const result = await call('pdf_merge', { files: [{ file: at('a.pdf') }], output: at('exists.pdf') });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /already exists/);
    assert.equal(await pageCount(at('exists.pdf')), 1);
  });

  test('pdf_split writes one file per range', async () => {
    // Given
    await textPdf(at('split.pdf'), [['1'], ['2'], ['3'], ['4']]);

    // When
    const result = await call('pdf_split', { file: at('split.pdf'), ranges: '1-3, 4' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(await pageCount(at('split-1-3.pdf')), 3);
    assert.equal(await pageCount(at('split-4.pdf')), 1);
  });

  test('pdf_split rejects ranges past the last page', async () => {
    // When
    const result = await call('pdf_split', { file: at('split.pdf'), ranges: '9-10' });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /Invalid page ranges/);
  });

  test('pdf_organize reorders, deletes and rotates pages', async () => {
    // Given
    await textPdf(at('org.pdf'), [['1'], ['2'], ['3']]);

    // When
    const result = await call('pdf_organize', { file: at('org.pdf'), pages: '3, 1', rotate: 90, rotatePages: '1' });

    // Then
    assert.equal(result.isError, false, result.text);
    const doc = await PDFDocument.load(await readFile(at('org-organized.pdf')));
    assert.deepEqual(doc.getPages().map((p) => p.getRotation().angle), [0, 90]);
  });

  test('pdf_edit protects with a password and unlocks again', async () => {
    // Given
    await textPdf(at('secret.pdf'), [['confidential']]);

    // When
    const locked = await call('pdf_edit', { file: at('secret.pdf'), output: at('locked.pdf'), protect: { userPassword: 'parola1' }, pageNumbers: {} });
    const info = await call('pdf_info', { file: at('locked.pdf'), password: 'parola1' });
    const unlocked = await call('pdf_edit', { file: at('locked.pdf'), output: at('unlocked.pdf'), password: 'parola1' });

    // Then
    assert.equal(locked.isError, false, locked.text);
    assert.equal(JSON.parse(info.text).encrypted, true);
    assert.equal(unlocked.isError, false, unlocked.text);
    assert.equal(await pageCount(at('unlocked.pdf')), 1);
  });

  test('pdf_edit fails with a wrong password', async () => {
    // When
    const result = await call('pdf_edit', { file: at('locked.pdf'), output: at('wrong.pdf'), password: 'gresit' });

    // Then
    assert.equal(result.isError, true);
  });

  test('pdf_form_read and pdf_form_fill round-trip values with diacritics', async () => {
    // Given
    await formPdf(at('form.pdf'));

    // When
    const fields = JSON.parse((await call('pdf_form_read', { file: at('form.pdf') })).text);
    const filled = await call('pdf_form_fill', { file: at('form.pdf'), values: { nume: 'Țăran Ștefan', acord: true }, flatten: false });
    const after = JSON.parse((await call('pdf_form_read', { file: at('form-filled.pdf') })).text);

    // Then
    assert.deepEqual(fields.map((f) => [f.name, f.type]), [['nume', 'text'], ['acord', 'checkbox']]);
    assert.equal(filled.isError, false, filled.text);
    assert.deepEqual(after.map((f) => f.value), ['Țăran Ștefan', true]);
  });

  test('pdf_to_excel finds a table', async () => {
    // Given
    await textPdf(at('prices.pdf'), [[['Product', 'Qty', 'Price'], ['Apples', '3', '4,50'], ['Pears', '10', '12,00'], ['Plums', '2', '1.234,56']]]);

    // When
    const result = await call('pdf_to_excel', { file: at('prices.pdf'), numbers: 'comma' });

    // Then
    assert.equal(result.isError, false, result.text);
    const sheet = new TextDecoder().decode(unzipSync(await readFile(at('prices.xlsx')))['xl/worksheets/sheet1.xml']);
    assert.match(sheet, /Apples/);
    assert.match(sheet, /<v>1234\.56<\/v>/);
  });

  test('pdf_to_word keeps the text', async () => {
    // Given
    await textPdf(at('letter.pdf'), [['Dear reader,', 'This is a letter.']]);

    // When
    const result = await call('pdf_to_word', { file: at('letter.pdf') });

    // Then
    assert.equal(result.isError, false, result.text);
    const xml = new TextDecoder().decode(unzipSync(await readFile(at('letter.docx')))['word/document.xml']);
    assert.match(xml, /Dear reader,/);
  });
});

describe('anonymize', () => {
  test('document_anonymize replaces personal data in text without returning it', async () => {
    // When
    const result = await call('document_anonymize', {
      text: 'Reclamantul POPESCU ION, CNP 1800101125801, tel. 0722 123 456. Mr. John Smith wrote to john@example.com. Popescu a plătit.',
      language: 'ro',
    });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /Reclamantul \[Persoana 1\], CNP \[Cod 1\], tel\. \[Telefon 1\]\. Mr\. \[Persoana 2\]/);
    assert.match(result.text, /\[Persoana 1\] a plătit/);
    assert.doesNotMatch(result.text, /1800101125801|POPESCU|Smith|example\.com/);
  });

  test('document_anonymize rewrites a Word file and writes the key apart', async () => {
    // Given
    const docx = buildDocx([{ type: 'paragraph', runs: [{ text: 'Witness: Mrs. ' }, { text: 'Anna Müller', bold: true }, { text: ', IBAN RO49 AAAA 1B31 0075 9384 0000.' }] }], {
      width: 595,
      height: 842,
      margin: 56,
    });
    await writeFile(at('witness.docx'), docx);

    // When
    const result = await call('document_anonymize', { file: at('witness.docx'), style: 'initials', key_output: at('witness-key.csv') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.doesNotMatch(result.text, /Müller|RO49/);
    const xml = new TextDecoder().decode(unzipSync(await readFile(at('witness-anonymized.docx')))['word/document.xml']);
    assert.match(xml, /A\.M\./);
    assert.doesNotMatch(xml, /Müller|RO49 AAAA/);
    assert.match(await readFile(at('witness-key.csv'), 'utf8'), /A\.M\.,Anna Müller,person,1/);
  });
});

describe('deadline', () => {
  test('legal_deadline counts clear days and skips Orthodox Easter', async () => {
    // When
    const result = await call('legal_deadline', { system: 'ro-civil', start: '2026-03-10', amount: 30, unit: 'days', language: 'ro' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^2026-04-14 \(marți, 14 aprilie 2026\)/);
    assert.match(result.text, /10 aprilie 2026 e sărbătoare legală/);
  });

  test('legal_deadline uses the holidays of the chosen country', async () => {
    const result = await call('legal_deadline', { system: 'eu', start: '2026-12-23', amount: 2, unit: 'days', country: 'DE' });
    assert.match(result.text, /^2026-12-28/);
  });
});

describe('letters', () => {
  test('legal_letter returns a GDPR request and lists what is missing', async () => {
    const result = await call('legal_letter', { document: 'gdprErasure', language: 'de', sender: { name: 'Anna Müller' }, fields: { groundConsent: true } });
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /Still empty: recipientName/);
    assert.match(result.text, /Art\. 17/);
    assert.match(result.text, /DSGVO/);
  });

  test('legal_letter writes a Romanian formal notice as PDF', async () => {
    const result = await call('legal_letter', {
      document: 'formalNotice',
      language: 'ro',
      sender: { name: 'Ion Popescu' },
      recipient: { name: 'SC Exemplu SRL' },
      fields: { amount: 1250.5, basis: 'facturii nr. 123', dueDate: '2026-09-01' },
      output: at('somatie.pdf'),
    });
    assert.equal(result.isError, false, result.text);
    assert.equal(await pageCount(at('somatie.pdf')), 1);
  });
});

describe('office', () => {
  test('office_to_pdf converts a Word document', async () => {
    // Given
    const docx = buildDocx([{ type: 'paragraph', runs: [{ text: 'Bună ziua' }] }], { width: 595, height: 842, margin: 56 });
    await writeFile(at('doc.docx'), docx);

    // When
    const result = await call('office_to_pdf', { file: at('doc.docx') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(await pageCount(at('doc.pdf')), 1);
  });

  test('office_to_pdf converts a workbook', async () => {
    // Given
    await writeFile(at('book.xlsx'), buildXlsx([{ name: 'Date', rows: [['Nume', 'Suma'], ['Ana', 10]] }]));

    // When
    const result = await call('office_to_pdf', { file: at('book.xlsx') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.ok((await pageCount(at('book.pdf'))) >= 1);
  });

  test('office_to_pdf rejects other file types', async () => {
    // Given
    await writeFile(at('notes.txt'), 'hello');

    // When
    const result = await call('office_to_pdf', { file: at('notes.txt') });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /Unsupported file type/);
  });
});

describe('efactura', () => {
  test('efactura_read reports correct totals', async () => {
    // Given
    await writeFile(at('ok.xml'), EFACTURA.replace('PAYABLE', '121.00'));

    // When
    const [invoice] = JSON.parse((await call('efactura_read', { file: at('ok.xml') })).text);

    // Then
    assert.equal(invoice.number, 'FCT 0042');
    assert.equal(invoice.supplier.name, 'Furnizor Ștefănescu SRL');
    assert.equal(invoice.totalsOk, true);
  });

  test('efactura_read flags an amount due that does not add up', async () => {
    // Given
    await writeFile(at('bad.xml'), EFACTURA.replace('PAYABLE', '130.00'));

    // When
    const [invoice] = JSON.parse((await call('efactura_read', { file: at('bad.xml') })).text);

    // Then
    assert.equal(invoice.totalsOk, false);
    assert.deepEqual(invoice.issues, [{ rule: 'Amount due', expected: 121, actual: 130 }]);
  });

  test('efactura_read reports XML that is not an invoice', async () => {
    // Given
    await writeFile(at('other.xml'), '<?xml version="1.0"?><Order/>');

    // When
    const [entry] = JSON.parse((await call('efactura_read', { file: at('other.xml') })).text);

    // Then
    assert.equal(entry.error, 'Not a UBL Invoice or CreditNote');
  });

  test('efactura_to_pdf writes a PDF named after the invoice', async () => {
    // When
    const result = await call('efactura_to_pdf', { file: at('ok.xml') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.ok((await pageCount(at('factura-FCT_0042.pdf'))) >= 1);
  });
});

describe('files', () => {
  test('image_strip_metadata removes EXIF and comments but keeps the image data', async () => {
    // Given
    const original = jpegWithMetadata();
    await writeFile(at('photo.jpg'), original);

    // When
    const result = await call('image_strip_metadata', { files: [at('photo.jpg')] });

    // Then
    assert.equal(result.isError, false, result.text);
    const clean = await readFile(at('photo-clean.jpg'));
    assert.equal(clean.includes(Buffer.from('Exif')), false);
    assert.equal(clean.includes(Buffer.from('secret location')), false);
    assert.deepEqual([...clean.subarray(-11)], [...original.subarray(-11)]);
  });

  test('archive_create zips a folder with its structure and archive_extract restores it', async () => {
    // Given
    await mkdir(at('pack/sub'), { recursive: true });
    await writeFile(at('pack/a.txt'), 'alpha '.repeat(200));
    await writeFile(at('pack/sub/b.txt'), 'beta');

    // When
    const created = await call('archive_create', { files: [at('pack')], output: at('pack.zip'), level: 'max' });
    const extracted = await call('archive_extract', { file: at('pack.zip'), outputDir: at('unpacked') });

    // Then
    assert.equal(created.isError, false, created.text);
    assert.match(created.text, /2 file\(s\).*% smaller/);
    assert.deepEqual(Object.keys(unzipSync(await readFile(at('pack.zip')))).sort(), ['pack/a.txt', 'pack/sub/b.txt']);
    assert.equal(extracted.isError, false, extracted.text);
    assert.equal(await readFile(at('unpacked/pack/a.txt'), 'utf8'), 'alpha '.repeat(200));
    assert.equal(await readFile(at('unpacked/pack/sub/b.txt'), 'utf8'), 'beta');
  });

  test('archive_create gzips one file, refuses several, and archive_extract skips escaping entries', async () => {
    // Given
    await writeFile(at('log.txt'), 'line\n'.repeat(300));
    await writeFile(at('evil.zip'), zipSync({ '../escape.txt': strToU8('nope'), 'ok.txt': strToU8('fine') }));

    // When
    const gz = await call('archive_create', { files: [at('log.txt')], format: 'gzip' });
    const many = await call('archive_create', { files: [at('log.txt'), at('evil.zip')], format: 'gzip' });
    const evil = await call('archive_extract', { file: at('evil.zip'), outputDir: at('evil') });

    // Then
    assert.equal(gz.isError, false, gz.text);
    assert.equal(Buffer.from(gunzipSync(await readFile(at('log.txt.gz')))).toString(), 'line\n'.repeat(300));
    assert.equal(many.isError, true);
    assert.match(evil.text, /Skipped \.\.\/escape\.txt/);
    assert.equal(await readFile(at('evil/ok.txt'), 'utf8'), 'fine');
    await assert.rejects(readFile(path.join(dir, 'escape.txt')));
  });

  test('file_checksum matches node:crypto and verifies an expected hash', async () => {
    // Given
    await writeFile(at('data.bin'), 'checksum me');
    const sha256 = createHash('sha256').update('checksum me').digest('hex');

    // When
    const ok = await call('file_checksum', { files: [at('data.bin')], expected: sha256 });
    const bad = await call('file_checksum', { files: [at('data.bin')], expected: 'a'.repeat(64) });

    // Then
    assert.match(ok.text, new RegExp(`OK\\n  SHA-256: ${sha256}`));
    assert.match(bad.text, /MISMATCH/);
  });
});

describe('cv', () => {
  test('cv_to_pdf typesets a CV with Romanian section titles and diacritics', async () => {
    // Given
    const cv = {
      name: 'Ștefan Țărănescu',
      email: 'stefan@example.ro',
      summary: 'Testare 100% & dezvoltare',
      experience: [{ role: 'QA Lead', org: 'Firma SRL', start: '2021', details: ['Echipa de 5', 'Teste e2e'] }],
      languages: [{ language: 'Engleză', level: 'C1' }],
    };

    // When
    const result = await call('cv_to_pdf', { cv, template: 'modern', lang: 'ro', output: at('cv.pdf'), saveTex: true });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(await pageCount(at('cv.pdf')), 1);
    const tex = await readFile(at('cv.tex'), 'utf8');
    assert.match(tex, /\\cvsection\{Experiență\}/);
    assert.match(tex, /\\cventry\{QA Lead\}\{2021 -- prezent\}\{Firma SRL\}/);
    assert.match(tex, /Testare 100\\% \\& dezvoltare/);
    assert.match(tex, /\\item Teste e2e/);
  });

  test('cv_to_pdf typesets the Academic template with projects and awards', async () => {
    // Given
    const cv = {
      name: 'Marian-Ionel Stefan',
      education: [
        { degree: 'M.Sc. in Computer Vision', school: 'Politehnica Bucharest', start: '2026', end: '2028' },
        { degree: 'B.Sc. in Applied Electronics', school: 'Politehnica Bucharest', start: '2022', end: '2026' },
      ],
      skills: [{ label: 'QA', items: 'Playwright, Detox' }],
      languages: [{ language: 'English', level: 'advanced' }],
      projects: [{ project: 'Portfolio', tech: 'React', link: 'github.com/smiromania', details: 'Side projects' }],
      awards: [{ award: '1st Place: CTF', issuer: 'Electron', date: 'Apr 2025', details: ['FPGA', 'Cryptography'] }],
    };

    // When
    const result = await call('cv_to_pdf', { cv, template: 'academic', output: at('academic.pdf'), saveTex: true });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(await pageCount(at('academic.pdf')), 1);
    const tex = await readFile(at('academic.tex'), 'utf8');
    assert.match(tex, /SmallCapsFont=lmromancaps10-regular\.otf/);
    assert.equal(tex.match(/\\cvhead\{Politehnica Bucharest\}/g).length, 1);
    assert.match(tex, /QA: & Playwright, Detox \\\\\nLanguages: & English \(advanced\)/);
    assert.match(tex, /\\textbf\{Portfolio\} \{\\itshape React\}\\cvright\{\\href\{https:\/\/github\.com\/smiromania\}/);
    assert.match(tex, /\\textbf\{1st Place: CTF\}\\cvright\{Electron\}\\par\nFPGA Cryptography\\cvright\{Apr 2025\}/);
  });

  test('cv_to_pdf compiles a .tex file and reports a missing package with its line', async () => {
    // Given
    await writeFile(at('ok.tex'), '\\documentclass{article}\n\\usepackage{fontspec}\n\\begin{document}\nОлена Ș\n\\end{document}\n');
    await writeFile(at('broken.tex'), '\\documentclass{article}\n\\usepackage{nosuchpackage}\n\\begin{document}x\\end{document}\n');

    // When
    const ok = await call('cv_to_pdf', { texFile: at('ok.tex') });
    const broken = await call('cv_to_pdf', { texFile: at('broken.tex') });

    // Then
    assert.equal(ok.isError, false, ok.text);
    assert.equal(await pageCount(at('ok.pdf')), 1);
    assert.equal(broken.isError, true);
    assert.match(broken.text, /File `nosuchpackage\.sty' not found\. \(line \d+\)/);
  });

  test('cv_to_pdf needs exactly one of cv, tex or texFile', async () => {
    // When
    const none = await call('cv_to_pdf', { output: at('none.pdf') });
    const both = await call('cv_to_pdf', { cv: { name: 'A' }, tex: '\\documentclass{article}', output: at('both.pdf') });

    // Then
    assert.equal(none.isError, true);
    assert.match(none.text, /exactly one of cv, tex or texFile/);
    assert.equal(both.isError, true);
    assert.match(both.text, /exactly one of cv, tex or texFile/);
  });
});

describe('text', () => {
  test('romanian_diacritics adds diacritics, flags ambiguous words and fixes cedillas', async () => {
    // Given
    const text = 'Stefan a mers la scoala si a invatat. Ştiu.';

    // When
    const added = await call('romanian_diacritics', { text, mode: 'add' });
    const removed = await call('romanian_diacritics', { text: 'Știință în țară', mode: 'remove' });

    // Then
    assert.equal(added.isError, false, added.text);
    assert.match(added.text, /Ștefan a mers la școală și a învățat\. Știu\./);
    assert.match(added.text, /^4 word\(s\) changed\. Check these.*\nscoala \/ școală \/ școala\n/);
    assert.match(removed.text, /^6 letter\(s\) changed\nStiinta in tara$/);
  });

  test('text_stats counts words, sentences and keywords', async () => {
    // Given
    await writeFile(at('stats.txt'), 'Playwright tests run fast. Playwright tests are stable!\n\nSecond paragraph here.');

    // When
    const result = await call('text_stats', { file: at('stats.txt') });

    // Then
    assert.match(result.text, /^Words: 11 \(9 unique\)/);
    assert.match(result.text, /Sentences: 3, paragraphs: 2, lines: 3/);
    assert.match(result.text, /playwright: 2 \(18\.2%\)/);
  });

  test('text_case cleans up lines, then changes the case', async () => {
    // When
    const snake = await call('text_case', { text: 'Hello World\nUser ID', case: 'snake' });
    const sorted = await call('text_case', { text: 'b\na\nb', cleanup: ['dedupeLines', 'sortLines'], case: 'upper' });
    const turkish = await call('text_case', { text: 'istanbul', case: 'upper', lang: 'tr' });

    // Then
    assert.equal(snake.text, 'hello_world\nuser_id');
    assert.equal(sorted.text, 'A\nB');
    assert.equal(turkish.text, 'İSTANBUL');
  });

  test('text_diff gives a unified diff with counts, or says the texts match', async () => {
    // When
    const changed = await call('text_diff', { left: 'a\nb\nc\n', right: 'a\nB\nc\nd\n' });
    const same = await call('text_diff', { left: 'A b\n', right: '  a b', ignoreCase: true, ignoreWhitespace: true });

    // Then
    assert.match(changed.text, /^2 line\(s\) added, 1 removed/);
    assert.match(changed.text, /-b\n\+B\n c\n\+d/);
    assert.equal(same.text, 'The texts are identical');
  });

  test('base64 round-trips a binary file and encodes URLs', async () => {
    // Given
    const bytes = new Uint8Array([0, 255, 16, 128, 7]);
    await writeFile(at('blob.bin'), bytes);

    // When
    const encoded = await call('base64', { mode: 'encode', file: at('blob.bin'), urlSafe: true });
    const decoded = await call('base64', { mode: 'decode', text: encoded.text, output: at('blob-copy.bin') });
    const asText = await call('base64', { mode: 'decode', text: encoded.text });
    const url = await call('base64', { mode: 'url-encode', text: 'a b&c=ș' });

    // Then
    assert.equal(encoded.text, 'AP8QgAc');
    assert.equal(decoded.isError, false, decoded.text);
    assert.deepEqual(new Uint8Array(await readFile(at('blob-copy.bin'))), bytes);
    assert.match(asText.text, /not text: pass output/);
    assert.equal(url.text, 'a%20b%26c%3D%C8%99');
  });

  test('password_generate makes passwords, passphrases and PINs with their entropy', async () => {
    // When
    const passwords = await call('password_generate', { count: 3, length: 16, symbols: false, noAmbiguous: true });
    const phrase = await call('password_generate', { kind: 'passphrase', words: 5, separator: ' ' });
    const pinCode = await call('password_generate', { kind: 'pin', length: 8 });

    // Then
    const [list] = passwords.text.split('\n\n');
    assert.equal(list.split('\n').length, 3);
    for (const value of list.split('\n')) assert.match(value, /^[A-HJ-NP-Za-km-np-z2-9]{16}$/);
    assert.match(phrase.text, /^[a-z-]+( [a-z-]+){4}\n\nEntropy: 65 bits each \(good\)$/);
    assert.match(pinCode.text, /^\d{8}\n\nEntropy: 27 bits each \(weak\)$/);
  });

  test('uuid makes v4 and v7 UUIDs and reads a v7 back', async () => {
    // When
    const v4 = await call('uuid', { count: 2 });
    const v7 = await call('uuid', { version: '7' });
    const info = await call('uuid', { inspect: v7.text });

    // Then
    for (const value of v4.text.split('\n')) assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.match(info.text, /Version: 7\nVariant: rfc\nCreated: \d{4}-/);
  });
});

describe('utility', () => {
  test('unit_convert converts to one unit or to the whole category', async () => {
    // When
    const miles = await call('unit_convert', { value: 26.2, from: 'mi', to: 'km' });
    const temperature = await call('unit_convert', { value: 100, from: 'c' });
    const wrong = await call('unit_convert', { value: 1, from: 'kg', to: 'km' });

    // Then
    assert.equal(miles.text, '26.2 mi = 42.1648128 km');
    assert.match(temperature.text, /100 °C = 212 °F/);
    assert.equal(wrong.isError, true);
    assert.match(wrong.text, /"km" is not a mass unit/);
  });

  test('timestamp_convert reads seconds and milliseconds and wall time in a zone, across DST', async () => {
    // When
    const seconds = await call('timestamp_convert', { timestamp: '1760270400', zones: ['UTC', 'Europe/Bucharest'] });
    const wall = await call('timestamp_convert', { date: '2026-01-15T09:30', zone: 'Europe/Bucharest', zones: ['America/New_York'] });

    // Then
    assert.match(seconds.text, /^Read as seconds\nISO 8601: 2025-10-12T12:00:00\.000Z\nUTC: 2025-10-12 12:00:00 \(UTC\+00\)\nEurope\/Bucharest: 2025-10-12 15:00:00 \(UTC\+03\)/);
    assert.match(seconds.text, /Milliseconds: 1760270400000/);
    assert.match(wall.text, /ISO 8601: 2026-01-15T07:30:00\.000Z\nAmerica\/New_York: 2026-01-15 02:30:00 \(UTC-05\)/);
  });

  test('color_convert gives every format, the contrast verdict and a passing colour', async () => {
    // When
    const result = await call('color_convert', { color: '#777777', background: '#ffffff' });

    // Then
    assert.match(result.text, /^hex: #777777\nrgb: rgb\(119 119 119\)\nhsl: hsl\(0 0% 47%\)/);
    assert.match(result.text, /Contrast on #ffffff: 4\.48:1\nAA normal text \(4\.5\): fail, AA large text \(3\): pass/);
    assert.match(result.text, /Nearest colour reaching 4\.5:1: #747474 \(4\.67:1\)/);
  });

  test('currency_convert converts at the ECB rates and names unknown codes', async () => {
    // When
    const result = await call('currency_convert', { amount: 100, from: 'eur', to: ['RON', 'USD'] });
    const wrong = await call('currency_convert', { amount: 1, from: 'EUR', to: ['XYZ'] });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^100 EUR = [\d,]+(\.\d+)? RON\n100 EUR = [\d,]+(\.\d+)? USD\n\nECB reference rates of \d{4}-\d{2}-\d{2}$/);
    assert.equal(wrong.isError, true);
    assert.match(wrong.text, /No ECB rate for XYZ/);
  });
});

describe('codes', () => {
  test('qr_create writes a Wi-Fi QR as PNG that code_read decodes back', async () => {
    // Given
    await call('qr_create', { type: 'wifi', fields: { ssid: 'Acasă', password: 'p@ss;1' }, output: at('wifi.png'), size: 600 });

    // When
    const result = await call('code_read', { files: [at('wifi.png')] });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /- QR Code, level M: WIFI:T:WPA;S:Acasă;P:p@ss\\;1;;\n {2}type: wifi\n {2}ssid: Acasă\n {2}password: p@ss;1\n {2}security: WPA/);
  });

  test('qr_create draws a styled SVG', async () => {
    // When
    const result = await call('qr_create', { type: 'url', text: 'app.ionelul.com', output: at('qr.svg'), dotStyle: 'dots', color: '#1f4e79' });

    // Then
    assert.match(result.text, /Content: https:\/\/app\.ionelul\.com/);
    const svg = await readFile(at('qr.svg'), 'utf8');
    assert.match(svg, /^<svg[^>]+viewBox/);
    assert.match(svg, /#1f4e79/);
  });

  test('barcode_create writes an EAN-13 PNG at 300 DPI, completing the check digit, that code_read reads', async () => {
    // When
    const made = await call('barcode_create', { type: 'ean13', text: '590123412345', output: at('ean.png') });
    const svg = await call('barcode_create', { type: 'code128', text: 'ABC-123', output: at('code.svg') });
    const read = await call('code_read', { files: [at('ean.png')] });
    const bad = await call('barcode_create', { type: 'ean13', text: '12AB', output: at('bad.png') });

    // Then
    assert.match(made.text, /300 DPI/);
    assert.match(svg.text, /\d+\.\d x \d+\.\d mm/);
    assert.match(read.text, /- EAN-13: 5901234123457\n {2}type: product/);
    assert.equal(bad.isError, true);
    assert.match(bad.text, /Not a valid ean13 value/);
  });

  test('code_read says when an image has no code', async () => {
    // Given
    await writeFile(at('white.png'), encodePng(64, 64, new Uint8Array(64 * 64 * 4).fill(255)));

    // When
    const result = await call('code_read', { files: [at('white.png')] });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(result.text, '  No code found');
  });
});

/** A width x height PNG: a red square on a transparent background. */
function squarePng(width, height) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = height / 4; y < (height * 3) / 4; y++) {
    for (let x = width / 4; x < (width * 3) / 4; x++) rgba.set([220, 30, 30, 255], (y * width + x) * 4);
  }
  return encodePng(width, height, rgba);
}

const pngSize = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];

describe('images', () => {
  test('image_convert shrinks a PNG into WebP and JPEG, keeping the aspect ratio', async () => {
    // Given
    await writeFile(at('square.png'), squarePng(400, 200));

    // When
    const webp = await call('image_convert', { files: [at('square.png')], format: 'webp', maxWidth: 100 });
    const jpeg = await call('image_convert', { files: [at('square.png')], format: 'jpeg', quality: 70, outputDir: at('out') });

    // Then
    assert.equal(webp.isError, false, webp.text);
    assert.match(webp.text, /square-converted\.webp: 100x50, /);
    assert.equal((await readFile(at('square-converted.webp'))).subarray(8, 12).toString(), 'WEBP');
    assert.match(jpeg.text, /out\/square\.jpg: 400x200, /);
    assert.deepEqual([...(await readFile(at('out/square.jpg'))).subarray(0, 2)], [0xff, 0xd8]);
  });

  test('image_convert resizes a PNG and keeps it a PNG', async () => {
    // When
    const result = await call('image_convert', { files: [at('square.png')], scale: 50, outputDir: at('half') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.deepEqual(pngSize(await readFile(at('half/square.png'))), [200, 100]);
  });

  test('image_convert writes a JPEG XL and reads it back', async () => {
    // When
    const jxl = await call('image_convert', { files: [at('square.png')], format: 'jxl', lossless: true, outputDir: at('jxl') });
    const png = await call('image_convert', { files: [at('jxl/square.jxl')], format: 'png', outputDir: at('jxl-back') });

    // Then
    assert.equal(jxl.isError, false, jxl.text);
    assert.match(jxl.text, /jxl\/square\.jxl: 400x200, /);
    assert.deepEqual([...(await readFile(at('jxl/square.jxl'))).subarray(0, 2)], [0xff, 0x0a]);
    assert.equal(png.isError, false, png.text);
    assert.deepEqual(pngSize(await readFile(at('jxl-back/square.png'))), [400, 200]);
  });

  test('image_to_svg traces a square into an SVG path', async () => {
    // When
    const result = await call('image_to_svg', { file: at('square.png'), preset: 'mono' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /square\.svg, .*\d+ paths from 400x200 pixels/);
    assert.match(await readFile(at('square.svg'), 'utf8'), /<svg[^>]*viewBox="0 0 400 200"/);
  });

  test('images_to_pdf puts a PNG and a WebP on A4 pages turned to fit them', async () => {
    // When
    const result = await call('images_to_pdf', { files: [at('square.png'), at('square-converted.webp')], output: at('album.pdf') });

    // Then
    assert.equal(result.isError, false, result.text);
    const doc = await PDFDocument.load(await readFile(at('album.pdf')));
    assert.deepEqual(doc.getPages().map((page) => page.getSize()).map(({ width, height }) => [Math.round(width), Math.round(height)]), [[842, 595], [842, 595]]);
  });
});

describe('invoice', () => {
  test('invoice_to_pdf writes a Romanian invoice with VAT rounded per rate and a logo', async () => {
    // Given
    await writeFile(at('logo.png'), squarePng(120, 60));
    const invoice = {
      number: 'FCT 0042',
      issueDate: '2026-10-12',
      dueDate: '2026-10-26',
      seller: { name: 'Furnizor Ștefănescu SRL', taxId: 'RO123456', iban: 'RO49AAAA1B31007593840000' },
      buyer: { name: 'Client SA' },
      items: [
        { description: 'Consultanță', qty: 3, price: 33.335 },
        { description: 'Carte', qty: 1, price: 50, vat: 11 },
      ],
      logo: at('logo.png'),
      lang: 'ro',
      output: at('factura.pdf'),
    };

    // When
    const result = await call('invoice_to_pdf', invoice);

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /Without VAT: 150,01 RON\nVAT 21% on 100,01: 21,00\nVAT 11% on 50,00: 5,50\nTotal: 176,51 RON$/);
    const doc = await PDFDocument.load(await readFile(at('factura.pdf')));
    assert.equal(doc.getPageCount(), 1);
    assert.equal(doc.getTitle(), 'Factură FCT 0042');
  });

  test('invoice_to_pdf rejects a date that is not YYYY-MM-DD', async () => {
    // When
    const result = await call('invoice_to_pdf', {
      number: '1', issueDate: '12.10.2026', seller: { name: 'A' }, buyer: { name: 'B' }, items: [{ description: 'x', qty: 1, price: 1 }], output: at('bad-date.pdf'),
    });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /Dates are YYYY-MM-DD \(got "12\.10\.2026"\)/);
  });
});

describe('ocr', () => {
  test('ocr_image reads Romanian text with comma-below diacritics', async () => {
    // Given
    const image = fileURLToPath(new URL('fixtures/text-ro.png', import.meta.url));

    // When
    const result = await call('ocr_image', { files: [image], languages: ['ron'], layout: 'lines' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.equal(result.text, 'Factura numărul 42 din octombrie\nȘtefan plătește 150 de lei până mâine.');
  });
});

describe('more images', () => {
  test('favicon_create writes the icon set, the .ico and the manifest', async () => {
    // When
    const result = await call('favicon_create', { file: at('square.png'), outputDir: at('icons'), paddingPercent: 10, name: 'Demo' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /Wrote 7 files/);
    assert.match(result.text, /<link rel="icon" href="\/favicon\.ico"/);
    assert.deepEqual(pngSize(await readFile(at('icons/apple-touch-icon.png'))), [180, 180]);
    const ico = await readFile(at('icons/favicon.ico'));
    assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4)], [1, 3]);
    assert.equal(JSON.parse(await readFile(at('icons/site.webmanifest'), 'utf8')).name, 'Demo');
  });

  test('logo_create writes an SVG logo with the initials and rejects a non-hex colour', async () => {
    // When
    const result = await call('logo_create', { name: 'Ionel & Co', tagline: 'Unelte', preset: 'ocean', textColor: '#123456', output: at('logo.svg') });
    const wrong = await call('logo_create', { name: 'X', textColor: 'red"/><script>', output: at('bad.svg') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^Wrote .*logo\.svg: \d+x\d+ SVG/);
    const svg = await readFile(at('logo.svg'), 'utf8');
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, />I&amp;<\/text>/);
    assert.match(svg, />Ionel &amp; Co<\/text>/);
    assert.match(svg, /stop-color="#0b3d91"/);
    assert.match(svg, /fill="#123456">Ionel/);
    assert.equal(wrong.isError, true);
  });

  test('gif_create joins images into a looping GIF', async () => {
    // When
    const result = await call('gif_create', { files: [at('square.png'), at('square-converted.webp')], output: at('anim.gif'), width: 120, delayMs: 300 });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /2 frames of 120x60/);
    const gif = await readFile(at('anim.gif'));
    assert.equal(gif.subarray(0, 6).toString(), 'GIF89a');
    assert.deepEqual([gif.readUInt16LE(6), gif.readUInt16LE(8)], [120, 60]);
  });

  test('image_palette finds the red square, ignoring the transparent background', async () => {
    // When
    const result = await call('image_palette', { file: at('square.png'), colors: 2 });

    // Then
    assert.match(result.text, /^#dc1e1e {2}100% {2}rgb\(220 30 30\)/);
  });

  test('image_metadata_read shows the GPS position and camera, and says when there is nothing', async () => {
    // Given
    await writeFile(at('gps.jpg'), jpegWithGps());

    // When
    const photo = await call('image_metadata_read', { file: at('gps.jpg') });
    const none = await call('image_metadata_read', { file: at('square.png') });

    // Then
    assert.equal(photo.isError, false, photo.text);
    assert.match(photo.text, /^GPS: 44\.500000, 26\.000000 \(https:\/\/www\.openstreetmap\.org\/\?mlat=44\.5&mlon=26/);
    assert.match(photo.text, /Make: Canon\nModel: EOS R6/);
    assert.equal(none.text, 'No metadata found');
  });
});

describe('more text', () => {
  test('markdown_to_html writes a styled page next to the Markdown file', async () => {
    // Given
    await writeFile(at('notes.md'), '# Plan\n\n- [x] **done**\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');

    // When
    const result = await call('markdown_to_html', { file: at('notes.md') });

    // Then
    assert.equal(result.isError, false, result.text);
    const html = await readFile(at('notes.html'), 'utf8');
    assert.match(html, /<title>Plan<\/title>/);
    assert.match(html, /<input checked="" disabled="" type="checkbox"> <strong>done<\/strong>/);
    assert.match(html, /<td>1<\/td>/);
  });

  test('regex_generate works out a regex from examples and leaves the counter-examples out', async () => {
    // When
    const result = await call('regex_generate', { examples: ['12.05.2024', '1.1.2023', '31/12/1999'], counterExamples: ['12:30'] });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^\* exact {4}\/\^\\d\{1,2\}\[\.\/\]\\d\{1,2\}\[\.\/\]\\d\{4\}\$\/$/m);
  });

  test('regex_generate builds a regex from a format and finds library patterns', async () => {
    // When
    const result = await call('regex_generate', { description: 'AA 99 AAA' });
    const cnp = await call('regex_generate', { description: 'cnp' });

    // Then
    assert.match(result.text, /^Format AA 99 AAA: \/\^\[A-Z\]\{2\} \\d\{2\} \[A-Z\]\{3\}\$\/$/m);
    assert.match(cnp.text, /^cnp: \/.+\/ {2}e\.g\. "1960101123456"$/m);
  });

  test('text_summarize keeps the key sentences in order', async () => {
    // Given
    const text =
      'Romania is a country in Southeast Europe. Its capital is Bucharest, the largest city in Romania. The country has a population of about 19 million people. Romania joined the European Union in 2007. ' +
      'The Carpathian Mountains cross the country from north to west. The Danube forms much of the border with Serbia and Bulgaria. Romanian is the official language of Romania. Tourism in the mountains and on the Black Sea coast is important for the economy.';

    // When
    const result = await call('text_summarize', { text, share: 0.25 });

    // Then
    const lines = result.text.split('\n');
    assert.equal(lines.length, 2);
    assert.equal(lines[0], '- Romania is a country in Southeast Europe.');
  });

  test('regex_test lists matches with groups and applies a replacement', async () => {
    // When
    const result = await call('regex_test', { pattern: '(?<y>\\d{4})-(\\d{2})', text: 'from 2025-10 to 2026-01', replace: '$2/$<y>' });

    // Then
    assert.equal(result.text, '2 match(es)\n[5-12] "2025-10"  $1="2025" $2="10" y="2025"\n[16-23] "2026-01"  $1="2026" $2="01" y="2026"\n\nReplaced:\nfrom 10/2025 to 01/2026');
  });

  test('lorem_ipsum starts with the classic sentence', async () => {
    // When
    const result = await call('lorem_ipsum', { unit: 'words', count: 7 });

    // Then
    assert.match(result.text, /^lorem ipsum dolor sit amet \w+ \w+$/);
  });
});

describe('pdf sign', () => {
  test('pdf_sign stamps the last page at the bottom right, keeping the image proportions', async () => {
    // Given
    await textPdf(at('contract.pdf'), [['Page one'], ['Page two']]);

    // When
    const result = await call('pdf_sign', { file: at('contract.pdf'), image: at('square.png'), widthMM: 40 });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /contract-signed\.pdf: signed page\(s\) 2,/);
    const doc = await PDFDocument.load(await readFile(at('contract-signed.pdf')));
    assert.equal(doc.getPageCount(), 2);
    const content = (n) => doc.getPage(n).node.Contents();
    assert.notEqual(String(content(1)), String(content(0)));
  });
});

/** A 3 s, 320x240, 25 fps test pattern (H.264 unless `codec`), with a tone unless `silent`; the container follows the extension. */
function sampleVideo(file, { silent = false, codec = ['libx264', '-pix_fmt', 'yuv420p'], size = '320x240', rate = 25, duration = 3 } = {}) {
  const tone = silent ? [] : ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${duration}`];
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=${rate}:duration=${duration}`, ...tone, '-c:v', ...codec, '-shortest', '-y', file]);
}

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('video', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, () => {
  test('video_convert turns an MP4 into a smaller-height WebM, keeping the aspect ratio and the sound', async () => {
    // Given
    sampleVideo(at('clip.mp4'));

    // When
    const result = await call('video_convert', { file: at('clip.mp4'), format: 'webm', maxHeight: 120, quality: 'low' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /clip\.webm: vp9 160x120, opus, 3\.0 s, \d+ kB -> \d+ kB$/);
    assert.equal((await readFile(at('clip.webm'))).readUInt32BE(0), 0x1a45dfa3);
  });

  test('video_convert trims a clip and drops its sound', async () => {
    // Given
    sampleVideo(at('trim.mp4'));

    // When
    const result = await call('video_convert', { file: at('trim.mp4'), output: at('trim-short.mp4'), start: 1, end: 2.5, mute: true });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /trim-short\.mp4: h264 320x240, no sound, 1\.5 s,/);
  });

  test('video_convert extracts the sound to MP3', async () => {
    // Given
    sampleVideo(at('song.mp4'));

    // When
    const result = await call('video_convert', { file: at('song.mp4'), output: at('song.mp3') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /song\.mp3: mp3, 3\.0 s,/);
    const bytes = await readFile(at('song.mp3'));
    assert.ok(bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 0xff);
  });

  test('video_convert says when a video has no sound to extract and leaves no file behind', async () => {
    // Given
    sampleVideo(at('silent.mp4'), { silent: true });

    // When
    const result = await call('video_convert', { file: at('silent.mp4'), format: 'wav' });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /has no sound to extract/);
    await assert.rejects(readFile(at('silent.wav')));
  });

  test('video_convert refuses to overwrite an existing file', async () => {
    // Given
    sampleVideo(at('keep.mp4'));
    await writeFile(at('keep.webm'), 'mine');

    // When
    const result = await call('video_convert', { file: at('keep.mp4'), format: 'webm' });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /already exists/);
    assert.equal(await readFile(at('keep.webm'), 'utf8'), 'mine');
  });

  test('video_convert turns an H.265 MKV back into an H.264 MP4', async () => {
    // Given
    sampleVideo(at('hevc.mkv'), { codec: ['libx265', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error'] });

    // When
    const result = await call('video_convert', { file: at('hevc.mkv'), format: 'mp4', videoCodec: 'h264' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /hevc\.mp4: h264 320x240, aac, 3\.0 s,/);
  });

  test('video_convert encodes H.265 into MP4 tagged hvc1 for Apple players', async () => {
    // Given
    sampleVideo(at('to-hevc.mp4'));

    // When
    const result = await call('video_convert', { file: at('to-hevc.mp4'), videoCodec: 'h265', quality: 'low' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /to-hevc-converted\.mp4: hevc 320x240, aac,/);
    assert.ok((await readFile(at('to-hevc-converted.mp4'))).includes('hvc1'));
  });

  test('video_convert copies the streams into MKV without re-encoding', async () => {
    // Given
    sampleVideo(at('remux.mp4'));
    const before = (await readFile(at('remux.mp4'))).length;

    // When
    const result = await call('video_convert', { file: at('remux.mp4'), format: 'mkv', videoCodec: 'copy', audioCodec: 'copy' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /remux\.mkv: h264 320x240, aac, 3\.0 s,/);
    const after = (await readFile(at('remux.mkv'))).length;
    assert.ok(Math.abs(after - before) / before < 0.1, `${before} -> ${after} bytes`);
  });

  test('video_convert turns an MPEG-4 AVI into an MPEG-TS stream', async () => {
    // Given
    sampleVideo(at('old.avi'), { codec: ['mpeg4', '-q:v', '5'] });

    // When
    const result = await call('video_convert', { file: at('old.avi'), format: 'ts' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /old\.ts: h264 320x240, aac,/);
    assert.equal((await readFile(at('old.ts')))[0], 0x47);
  });

  test('video_convert says which codecs a WebM takes', async () => {
    // Given
    sampleVideo(at('wrong.mp4'));

    // When
    const result = await call('video_convert', { file: at('wrong.mp4'), format: 'webm', videoCodec: 'h264' });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /webm takes the video codecs vp9, av1, vp8, not h264/);
  });

  test('video_frames keeps one frame per scene, named by its time', async () => {
    // Given 6 s in three 2 s shots: a test pattern, solid red, a Mandelbrot set
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=2', '-f', 'lavfi', '-i', 'color=c=red:size=320x240:rate=25:duration=2', '-f', 'lavfi', '-i', 'mandelbrot=size=320x240:rate=25', '-filter_complex', '[2]trim=duration=2,setpts=PTS-STARTPTS[m];[0][1][m]concat=n=3:v=1[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', at('shots.mp4')]);

    // When
    const result = await call('video_frames', { file: at('shots.mp4'), mode: 'scenes', format: 'jpg' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /Wrote 3 frame\(s\)/);
    assert.match(result.text, /shots-00m00s000\.jpg\nshots-00m02s000\.jpg\nshots-00m04s000\.jpg/);
    assert.deepEqual([...(await readFile(at('shots-frames/shots-00m02s000.jpg'))).subarray(0, 3)], [0xff, 0xd8, 0xff]);
  });

  test('video_frames spreads a set number of smaller frames over the clip', async () => {
    // Given
    sampleVideo(at('spread.mp4'), { silent: true });

    // When
    const result = await call('video_frames', { file: at('spread.mp4'), mode: 'count', count: 3, width: 160, folder: at('stills') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /Wrote 3 frame\(s\) to .*stills/);
    const png = await readFile(at('stills/spread-00m00s520.png'));
    assert.equal(png.readUInt32BE(16), 160);
  });

  test('video_remove_background keys out a green screen into a transparent WebM', async () => {
    // Given a test pattern sliding over green, with a tone
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x00b140:size=320x240:rate=25:duration=2', '-f', 'lavfi', '-i', 'testsrc=size=120x120:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-filter_complex', "[0][1]overlay=x='60+40*sin(t*3)':y=60:shortest=1[v]", '-map', '[v]', '-map', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-y', at('green.mp4')]);

    // When
    const result = await call('video_remove_background', { file: at('green.mp4') });

    // Then the green is found by itself and turned transparent, the subject stays, and the sound is kept
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /green-transparent\.webm: background #00[a-f][0-9a-f][0-6][0-9a-f] removed \(transparent VP9\)/);
    const frame = execFileSync('ffmpeg', ['-v', 'error', '-c:v', 'libvpx-vp9', '-i', at('green-transparent.webm'), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
    const alpha = (x, y) => frame[(y * 320 + x) * 4 + 3];
    assert.ok(alpha(5, 5) < 10, `corner alpha ${alpha(5, 5)}`);
    assert.ok(alpha(120, 120) > 245, `centre alpha ${alpha(120, 120)}`);
    assert.match(spawnSync('ffmpeg', ['-hide_banner', '-i', at('green-transparent.webm')]).stderr.toString(), /Audio: opus/);
  });

  test('video_remove_watermark finds a static logo and fills it in every frame', async () => {
    // Given a scrolling test pattern under a static white logo with a black bar, with a tone
    watermarked(at('logo.mp4'));

    // When
    const result = await call('video_remove_watermark', { file: at('logo.mp4') });

    // Then the logo is found by itself, filled, and the sound is kept
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /logo-clean\.mp4: 1 area\(s\) filled \(found automatically\)/);
    assert.ok(logoShare(at('logo.mp4')) > 0.9);
    assert.ok(logoShare(at('logo-clean.mp4')) < 0.05, `logo share ${logoShare(at('logo-clean.mp4'))}`);
    assert.match(spawnSync('ffmpeg', ['-hide_banner', '-i', at('logo-clean.mp4')]).stderr.toString(), /Audio: aac/);
  });

  test('video_remove_watermark blurs the given regions only', async () => {
    // Given
    watermarked(at('marked.mp4'));

    // When
    const result = await call('video_remove_watermark', { file: at('marked.mp4'), regions: [{ x: 232, y: 10, width: 76, height: 38 }], method: 'blur', output: at('blurred.mp4') });

    // Then the area is blurred and the rest of the frame is left as it was
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /blurred\.mp4: 1 area\(s\) blurred \(76x38 at 232,10\)/);
    assert.ok(logoShare(at('blurred.mp4')) < 0.5, `logo share ${logoShare(at('blurred.mp4'))}`);
    const pixel = (file) => [...frameAt(file).subarray((200 * 320 + 40) * 4, (200 * 320 + 40) * 4 + 3)];
    pixel(at('marked.mp4')).forEach((v, i) => assert.ok(Math.abs(v - pixel(at('blurred.mp4'))[i]) < 24));
  });

  test('video_remove_watermark says when no static watermark is found', async () => {
    // Given a moving pattern with nothing that stays in place
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15:duration=2', '-vf', 'scroll=h=0.015:v=0.01', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', at('plain.mp4')]);

    // When
    const result = await call('video_remove_watermark', { file: at('plain.mp4') });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /No watermark that stays in place was found/);
  });

  test('audio_denoise turns a noisy recording down and keeps its length', async () => {
    // Given 2 s of loud white noise
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=d=2:c=white:a=0.3:r=44100', '-y', at('noisy.wav')]);

    // When
    const result = await call('audio_denoise', { file: at('noisy.wav') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /noisy-clean\.wav: 2\.0 s with the background noise removed/);
    const rms = (wav) => {
      const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, Math.floor((wav.length - 44) / 2));
      return Math.sqrt(samples.reduce((sum, v) => sum + (v / 32768) ** 2, 0) / samples.length);
    };
    const before = rms(execFileSync('ffmpeg', ['-v', 'error', '-i', at('noisy.wav'), '-ac', '1', '-f', 'wav', '-']));
    const after = rms(await readFile(at('noisy-clean.wav')));
    assert.ok(after < before / 10, `rms ${before} -> ${after}`);
  });

  test('video_to_gif turns a clip into a looping GIF no wider than asked', async () => {
    // Given
    sampleVideo(at('moving.mp4'));

    // When
    const result = await call('video_to_gif', { file: at('moving.mp4'), start: 0.5, end: 2.5, width: 200, fps: 8 });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /moving\.gif: 200x150, 2\.0 s at 8 fps, \d+ kB$/);
    const gif = await readFile(at('moving.gif'));
    assert.equal(gif.subarray(0, 6).toString(), 'GIF89a');
    assert.deepEqual([gif.readUInt16LE(6), gif.readUInt16LE(8)], [200, 150]);
    assert.ok(gif.includes('NETSCAPE2.0'));
  });

  test('video_to_gif keeps a small video at its own size', async () => {
    // Given
    sampleVideo(at('small.mp4'));

    // When
    const result = await call('video_to_gif', { file: at('small.mp4'), output: at('gifs/small.gif'), loop: false });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /small\.gif: 320x240, 3\.0 s at 10 fps/);
    assert.ok(!(await readFile(at('gifs/small.gif'))).includes('NETSCAPE2.0'));
  });

  test('video_to_gif rejects an end before the start', async () => {
    // Given
    sampleVideo(at('backwards.mp4'));

    // When
    const result = await call('video_to_gif', { file: at('backwards.mp4'), start: 2, end: 1 });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /end must be after start/);
  });
});

describe('upscale', () => {
  test('image_upscale enlarges a transparent PNG 2x and keeps it a PNG', async () => {
    // Given
    await writeFile(at('icon.png'), squarePng(24, 16));

    // When
    const result = await call('image_upscale', { files: [at('icon.png')], model: 'anime' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /icon-2x\.png: 24x16 -> 48x32/);
    assert.deepEqual(pngSize(await readFile(at('icon-2x.png'))), [48, 32]);
  });
  test('image_upscale enlarges 4x into WebP in another folder', async () => {
    // Given
    await writeFile(at('small.png'), squarePng(20, 20));

    // When
    const result = await call('image_upscale', { files: [at('small.png')], scale: 4, format: 'webp', outputDir: at('big') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /big\/small-4x\.webp: 20x20 -> 80x80/);
    assert.equal((await readFile(at('big/small-4x.webp'))).subarray(8, 12).toString(), 'WEBP');
  });
  test('video_upscale enlarges a short clip 2x and keeps the sound', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
    // Given
    sampleVideo(at('tiny.mp4'), { size: '64x48', rate: 10, duration: 1 });

    // When
    const result = await call('video_upscale', { file: at('tiny.mp4'), model: 'anime' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /tiny-2x\.mp4: 128x96, 10 frames, 1\.0 s, aac,/);
  });
  test('video_upscale reads an OpenCV MPEG-4 video and upscales only the chosen part', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
    // Given
    sampleVideo(at('opencv.mp4'), { silent: true, codec: ['mpeg4', '-tag:v', 'mp4v'], size: '64x48', rate: 10, duration: 2 });

    // When
    const result = await call('video_upscale', { file: at('opencv.mp4'), model: 'anime', scale: 4, start: 0.5, end: 1, output: at('opencv-big.mp4') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /opencv-big\.mp4: 256x192, 5 frames, 0\.5 s, no sound,/);
  });
  test('video_upscale refuses a result above 4K', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
    // Given
    sampleVideo(at('hd.mp4'), { silent: true, size: '1280x720', rate: 10, duration: 0.3 });

    // When
    const result = await call('video_upscale', { file: at('hd.mp4'), scale: 4 });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /1280x720 at 4x would pass 4K/);
  });
});

describe('ai', () => {
  const PORTRAIT = fileURLToPath(new URL('../../e2e/support/media/portrait.jpg', import.meta.url));

  test('image_remove_background cuts the subject out into a transparent PNG', async () => {
    // Given
    await writeFile(at('portrait.jpg'), await readFile(PORTRAIT));

    // When
    const result = await call('image_remove_background', { files: [at('portrait.jpg')] });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /portrait-no-bg\.png: 480x600, \d+ kB, subject [3-5]\d% of the photo/);
    const png = await readFile(at('portrait-no-bg.png'));
    assert.deepEqual(pngSize(png), [480, 600]);
    assert.equal(png[25], 6, 'colour type RGBA');
  });

  test('image_remove_background crops to the subject on white as JPEG', async () => {
    // When
    const result = await call('image_remove_background', { files: [at('portrait.jpg')], background: '#ffffff', crop: true, format: 'jpeg', outputDir: at('cut') });

    // Then
    assert.equal(result.isError, false, result.text);
    const [, width, height] = result.text.match(/cut\/portrait-no-bg\.jpg: (\d+)x(\d+)/).map(Number);
    assert.ok(width < 480 && height <= 600, `${width}x${height}`);
  });

  test('image_remove_background refuses a transparent JPEG', async () => {
    // When
    const result = await call('image_remove_background', { files: [at('portrait.jpg')], format: 'jpeg' });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /JPEG has no transparency/);
  });
});

describe('nutrition', () => {
  test('nutrition_targets gives the Mifflin-St Jeor target and macros', async () => {
    // When
    const result = await call('nutrition_targets', { sex: 'female', age: 30, height: 165, weight: 65, activity: 'light' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^Daily target: 1884 kcal\nProtein 104 g, carbs 225 g, fat 63 g, fibre 26 g/);
    assert.match(result.text, /BMR\): 1370 kcal; with activity \(TDEE\): 1884 kcal\nBMI 23\.9 \(normal\)/);
  });

  test('food_search finds foods in the chosen language with a portion', async () => {
    // When
    const result = await call('food_search', { query: 'mar', language: 'ro', limit: 1 });

    // Then
    assert.equal(result.text, '- Măr [apple]: per 100 g 52 kcal, protein 0.3 g, carbs 13.8 g, fat 0.2 g, fibre 2.4 g; 1 piece = 182 g (95 kcal)');
  });

  test('meal_nutrition adds up list foods and a custom item', async () => {
    // When
    const result = await call('meal_nutrition', {
      items: [{ food: 'banana' }, { food: 'oats', grams: 50 }, { name: 'Cola', per100: { kcal: 42, protein: 0, carbs: 10.6, fat: 0 }, grams: 330 }],
    });
    const unknown = await call('meal_nutrition', { items: [{ food: 'unicorn' }] });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^- Banana, 118 g: 105 kcal/);
    assert.match(result.text, /\n\nTotal: 438 kcal, protein 9\.7 g, carbs 94\.9 g, fat 3\.8 g, fibre 8\.4 g$/);
    assert.equal(unknown.isError, true);
    assert.match(unknown.text, /Unknown food id "unicorn"/);
  });

  test('food_barcode refuses a code that is not a food barcode', async () => {
    // When
    const result = await call('food_barcode', { code: '12345' });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /8, 12, 13 or 14 digits/);
  });

  test('recipe_suggest fits the calories left and speaks the chosen language', async () => {
    // When
    const result = await call('recipe_suggest', { kcal: 500, protein: 35, meal: 'dinner', language: 'ro', limit: 1 });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^## Cod la cuptor cu roșii și cartofi \(dinner, 35 min, serves 2\)\nPer serving: 380 kcal/);
    assert.match(result.text, /\n1\. Taie cartofii/);
  });
});

describe('translate', () => {
  test('translate detects English and keeps the subtitle numbers, timings and blank lines', async () => {
    // Given
    await writeFile(at('talk.srt'), '1\n00:00:01,000 --> 00:00:03,000\nThe invoice is due on Friday.\n\n2\n00:00:03,500 --> 00:00:06,000\nPlease send the signed contract to the office.\n');

    // When
    const result = await call('translate', { file: at('talk.srt'), to: 'de' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /talk\.de\.srt: en \(detected\) to de with opus-mt-en-de \(113 MB of models\)/);
    assert.equal(
      await readFile(at('talk.de.srt'), 'utf8'),
      '1\n00:00:01,000 --> 00:00:03,000\nDie Rechnung ist am Freitag fällig.\n\n2\n00:00:03,500 --> 00:00:06,000\nBitte senden Sie den unterschriebenen Vertrag an das Büro.\n',
    );
  });

  test('translate refuses text already in the target language and unknown file types', async () => {
    // When
    const same = await call('translate', { text: 'The invoice is due on Friday and the contract is ready.', to: 'en' });
    const binary = await call('translate', { file: at('talk.pdf'), to: 'ro' });

    // Then
    assert.equal(same.isError, true);
    assert.match(same.text, /already in en \(detected\)/);
    assert.equal(binary.isError, true);
    assert.match(binary.text, /Only \.txt, \.md, \.srt, \.vtt, \.csv files/);
  });
});

describe('speech', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, () => {
  const SPEECH = fileURLToPath(new URL('fixtures/speech-en.mp3', import.meta.url));

  test('speech_to_text detects English and writes SRT subtitles', async () => {
    // Given
    await writeFile(at('speech.mp3'), await readFile(SPEECH));

    // When
    const result = await call('speech_to_text', { file: at('speech.mp3'), model: 'tiny', format: 'srt' });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /speech\.srt: 4\.2 s of audio in en \(detected\), \d+ segments/);
    const cues = (await readFile(at('speech.srt'), 'utf8')).trim().split('\n\n');
    cues.forEach((cue, i) => assert.match(cue, new RegExp(`^${i + 1}\\n00:00:0\\d,\\d{3} --> 00:00:0\\d,\\d{3}\\n.+$`)));
    const text = cues.map((cue) => cue.split('\n').slice(2).join(' ')).join(' ');
    assert.match(text, /^The invoice is due on Friday\. Please send the sign(ed)? contract to the office\.$/);
  });

  test('speech_to_text says when a file has no sound', async () => {
    // Given
    await writeFile(at('silent.png'), squarePng(40, 40));

    // When
    const result = await call('speech_to_text', { file: at('silent.png') });

    // Then
    assert.equal(result.isError, true);
    assert.match(result.text, /ffmpeg found no sound to read/);
  });
});

describe('romanian pay', () => {
  test('romanian_salary works out the net of the minimum wage with its tax-free part', async () => {
    // Given
    const wage = { amount: 4325, period: '2026-2' };

    // When
    const result = await call('romanian_salary', wage);

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /^Tax-free part of the minimum wage: 200 lei a month/m);
    assert.match(result.text, /^Net: 2,699 lei a month, 32,388 lei a year$/m);
    assert.match(result.text, /^Employer’s cost: 4,418 lei a month/m);
  });

  test('romanian_salary finds the gross for a wanted net and warns below the minimum wage', async () => {
    // When
    const net = await call('romanian_salary', { amount: 6000, from: 'net', period: '2026-2' });
    const low = await call('romanian_salary', { amount: 3000, period: '2026-2' });

    // Then
    assert.match(net.text, /^Gross: 10,257 lei a month/m);
    assert.match(net.text, /^Net: 6,000 lei a month/m);
    assert.match(low.text, /3,000 lei gross is below the minimum wage/);
  });

  test('romanian_business_tax ranks the ways to earn the same income', async () => {
    // Given
    const year = { income: 150000, expenses: 20000, period: '2026-2' };

    // When
    const { text, isError } = await call('romanian_business_tax', year);

    // Then
    assert.equal(isError, false, text);
    const left = [...text.matchAll(/^(.+): ([\d,]+) lei left/gm)].map(([, name, sum]) => [name, Number(sum.replaceAll(',', ''))]);
    assert.deepEqual(left, [
      ['Company (SRL), 1% micro-company', 98220],
      ['Company (SRL), 16% profit tax', 86868],
      ['Sole trader (PFA)', 83430],
      ['Employee, 10,595 lei gross a month', 74364],
    ]);
  });
});

describe('pdf_compare', () => {
  test('pdf_compare lists the changes and writes a marked report and a CSV', async () => {
    // Given
    await textPdf(at('v1.pdf'), [['The rent is 500 euro a month.', 'The tenant pays the bills.'], ['Signed in Cluj.']]);
    await textPdf(at('v2.pdf'), [['The rent is 650 euro a month.', 'The tenant pays all the bills.'], ['Signed in Cluj.']]);

    // When
    const result = await call('pdf_compare', { before: at('v1.pdf'), after: at('v2.pdf'), report: at('compared.pdf'), csv: at('compared.csv') });

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /% the same text, 2 changes \(1 changed, 1 added, 0 removed\)/);
    assert.match(result.text, /^1\. p\. 1 \/ 1: "500" became "650"$/m);
    assert.match(result.text, /^2\. p\. 1 \/ 1: added "all"$/m);
    assert.equal(await pageCount(at('compared.pdf')), 2);
    assert.match(await readFile(at('compared.csv'), 'utf8'), /"1","changed","1","1","500","650"/);
  });

  test('pdf_compare finds no changes in the same text with other page breaks', async () => {
    // Given
    await textPdf(at('flow1.pdf'), [['One two three', 'four five six']]);
    await textPdf(at('flow2.pdf'), [['One two three'], ['four five six']]);

    // When
    const result = await call('pdf_compare', { before: at('flow1.pdf'), after: at('flow2.pdf') });

    // Then
    assert.match(result.text, /: 100% the same text, 0 changes/);
  });

  test('pdf_compare says when a PDF has no text and which one needs a password', async () => {
    // Given
    await textPdf(at('blank.pdf'), [[]]);
    await textPdf(at('open.pdf'), [['Hello']]);
    await call('pdf_edit', { file: at('open.pdf'), output: at('compare-locked.pdf'), protect: { userPassword: 'secret' } });

    // When
    const blank = await call('pdf_compare', { before: at('blank.pdf'), after: at('blank.pdf') });
    const locked = await call('pdf_compare', { before: at('open.pdf'), after: at('compare-locked.pdf') });
    const unlocked = await call('pdf_compare', { before: at('open.pdf'), after: at('compare-locked.pdf'), after_password: 'secret' });

    // Then
    assert.equal(blank.isError, true);
    assert.match(blank.text, /Neither PDF has text/);
    assert.equal(locked.isError, true);
    assert.match(locked.text, /compare-locked\.pdf: password required/);
    assert.match(unlocked.text, /100% the same text/);
  });
});

describe('text_to_speech', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, () => {
  test('text_to_speech reads a dialogue that can be understood and writes its subtitles', async () => {
    // Given
    const text = '[F1] The invoice is due on Friday.\n[M2] Please send the signed contract to the office.';

    // When
    const result = await call('text_to_speech', { text, output: at('dialogue.mp3'), subtitles: 'srt' }, DOWNLOADS);
    const srt = await readFile(at('dialogue.srt'), 'utf8');
    const heard = [];
    for (const [i, [, from, to]] of [...srt.matchAll(/(\S+) --> (\S+)/g)].entries()) {
      spawnSync('ffmpeg', ['-y', '-i', at('dialogue.mp3'), '-ss', from.replace(',', '.'), '-to', to.replace(',', '.'), at(`line-${i}.wav`)]);
      heard.push((await call('speech_to_text', { file: at(`line-${i}.wav`), model: 'tiny', language: 'en' }, DOWNLOADS)).text);
    }

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /dialogue\.mp3, \d+ kB: \d+\.\d s in en \(detected\), voice F1, M2/);
    assert.match(srt, /^1\n00:00:00,000 --> .+\nThe invoice is due on Friday\.\n\n2\n.+\nPlease send the signed contract to the office\.\n$/);
    assert.equal(heard.length, 2);
    assert.match(heard[0], /invoice[^]*Friday/i);
    assert.match(heard[1], /contract[^]*office/i);
  });

  test('text_to_speech makes the sound of a tag and leaves it out of the subtitles', async () => {
    // Given
    const text = 'Astăzi a fost o zi lungă. <breath> Acum merg acasă.';

    // When
    const result = await call('text_to_speech', { text, language: 'ro', voice: 'M1', output: at('breath.wav'), subtitles: 'srt' }, DOWNLOADS);
    const srt = await readFile(at('breath.srt'), 'utf8');

    // Then
    assert.equal(result.isError, false, result.text);
    const [, end, start] = srt.match(/^1\n00:00:00,000 --> 00:00:(\S+)\nAstăzi a fost o zi lungă\.\n\n2\n00:00:(\S+) --> .+\nAcum merg acasă\.\n$/);
    const seconds = (stamp) => Number(stamp.replace(',', '.'));
    assert.ok(seconds(start) - seconds(end) > 0.2, srt);
  });

  test('speech_to_text tells the speakers of a dialogue apart', async () => {
    // Given
    const text = [
      '[F1] Good morning, and welcome to our show about the mountains.',
      '[M2] Thank you for the invitation, I am very happy to be here.',
      '[F1] Please tell us how you started to climb so many years ago.',
      '[M2] My father took me to the mountains when I was a small child.',
    ].join('\n');
    await call('text_to_speech', { text, output: at('interview.mp3') }, DOWNLOADS);

    // When
    const options = { file: at('interview.mp3'), model: 'tiny', language: 'en' };
    const dialogue = await call('speech_to_text', { ...options, speakers: true }, DOWNLOADS);
    const subtitles = await call('speech_to_text', { ...options, speaker_count: 2, format: 'srt' }, DOWNLOADS);

    // Then
    assert.equal(dialogue.isError, false, dialogue.text);
    assert.match(dialogue.text, /segments, 2 speakers\n/);
    const said = (await readFile(at('interview.txt'), 'utf8')).split('\n\n');
    const by = (speaker) => said.filter((turn) => turn.startsWith(`${speaker}: `)).join(' ');
    assert.match(by('Speaker 1'), /mountains|climb/);
    assert.match(by('Speaker 2'), /invitation|father/);
    assert.doesNotMatch(by('Speaker 1'), /invitation|father/);
    assert.equal(subtitles.isError, false, subtitles.text);
    assert.match(await readFile(at('interview.srt'), 'utf8'), /^1\n00:00:00,\d{3} --> .+\nSpeaker 1: Good morning/);
  });

  test('text_to_speech asks for an output and one source before it downloads anything', async () => {
    // When
    const noOutput = await call('text_to_speech', { text: 'Hello' });
    const both = await call('text_to_speech', { text: 'Hello', file: at('a.txt'), output: at('hello.mp3') });
    const format = await call('text_to_speech', { text: 'Hello', output: at('hello.xyz') });

    // Then
    assert.match(noOutput.text, /Pass output/);
    assert.match(both.text, /not both/);
    assert.match(format.text, /Pick an output ending in wav, mp3/);
    assert.ok([noOutput, both, format].every((result) => result.isError));
  });
});

describe('audio_separate', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, () => {
  /** Mean volume in dB of a file's sound after a filter. */
  const volume = (file, filter) => {
    const { stderr } = spawnSync('ffmpeg', ['-i', file, '-af', `${filter},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' });
    return Number(stderr.match(/mean_volume: (-?[\d.]+) dB/)[1]);
  };
  const BASS = 'bandpass=f=70:w=20';
  const VOICE = 'highpass=f=300';

  test('audio_separate parts a voice from a bass note', async () => {
    // Given
    const speech = fileURLToPath(new URL('fixtures/speech-en.mp3', import.meta.url));
    execFileSync('ffmpeg', ['-v', 'error', '-i', speech, '-f', 'lavfi', '-i', 'sine=frequency=70:duration=6', '-filter_complex', '[0]apad=whole_dur=6[v];[1]volume=2[b];[v][b]amix=inputs=2:normalize=0,aformat=channel_layouts=stereo', at('song.wav')]);

    // When
    const result = await call('audio_separate', { file: at('song.wav'), format: 'wav' }, DOWNLOADS);

    // Then
    assert.equal(result.isError, false, result.text);
    assert.match(result.text, /song\.wav: 6\.0 s separated/);
    assert.ok(volume(at('song-instrumental.wav'), BASS) - volume(at('song-vocals.wav'), BASS) > 15);
    assert.ok(volume(at('song-vocals.wav'), VOICE) - volume(at('song-instrumental.wav'), VOICE) > 8);
  });

  test('audio_separate refuses a wrong range and existing files', async () => {
    // Given
    await writeFile(at('tune.wav'), 'x');
    await writeFile(at('tune-vocals.mp3'), 'keep');

    // When
    const range = await call('audio_separate', { file: at('tune.wav'), start: 5, end: 4 });
    const kept = await call('audio_separate', { file: at('tune.wav'), parts: ['vocals'] });

    // Then
    assert.match(range.text, /end must be after start/);
    assert.match(kept.text, /tune-vocals\.mp3 already exists/);
    assert.equal(await readFile(at('tune-vocals.mp3'), 'utf8'), 'keep');
  });
});

describe('craft', () => {
  test('craft_apps lists the fifteen apps with the folders they may use', async () => {
    // Given
    const ids = ['photocraft', 'lightcraft', 'vectorcraft', 'figcraft', 'designcraft', 'filmcraft', 'effectcraft', 'materialcraft', 'texturecraft', 'wordcraft', 'gridcraft', 'deckcraft', 'pdfcraft', 'soundcraft', 'cadcraft'];

    // When
    const { text, isError } = await call('craft_apps', {});

    // Then
    assert.equal(isError, false);
    for (const id of ids) assert.match(text, new RegExp(`^${id}: `, 'm'));
    assert.match(text, /^photocraft: .*\(confined to the folders below\)\.$/m);
    assert.match(text, /^filmcraft: .*\(any file you can open\)\.$/m);
    assert.match(text, /Folders the confined apps may read and write: /);
  });

  test('craft_tools names the apps when the app is unknown', async () => {
    // Given
    const app = 'paintcraft';

    // When
    const { text, isError } = await call('craft_tools', { app });

    // Then
    assert.equal(isError, true);
    assert.match(text, /Unknown app "paintcraft"\. Apps: photocraft, .*cadcraft/);
  });

  test('craft_call points to the browser where an app has no command-line build', { skip: process.platform === 'darwin' && 'every app has a macOS build' }, async () => {
    // Given
    const app = 'cadcraft';

    // When
    const { text, isError } = await call('craft_call', { app, tool: 'list_commands' });

    // Then
    assert.equal(isError, true);
    assert.match(text, /no command-line build .* https:\/\/app\.ionelul\.com\/cadcraft/);
  });
});
