import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { pdfText } from './support/files.js';
import { expect, test } from './fixtures.js';

const TEXT = [
  'Subsemnatul POPESCU ION, domiciliat în Cluj-Napoca, str. Avram Iancu nr. 12, ap. 4, CNP 1800101125801, tel. 0722 123 456, e-mail ion.popescu@gmail.com, IBAN RO49 AAAA 1B31 0075 9384 0000.',
  'Reclamantul Popescu a cerut daune de la 01.02.2023, conform Legii nr. 134/2010.',
].join('\n');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

/** A .docx whose name is split over two runs (as Word often saves it), with an author in its properties. */
function docxWithSplitName() {
  const run = (text, bold) => `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const body = `<w:p>${run('Martorul ')}${run('Vasile ', true)}${run('Dumitrescu')}${run(', CNP 2900101125806, a declarat.')}</w:p><w:p>${run('Data ședinței: 12.03.2024.')}</w:p>`;
  return {
    name: 'declaratie.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(
      zipSync({
        '[Content_Types].xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
        ),
        '_rels/.rels': strToU8(
          '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        ),
        'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`),
        'docProps/core.xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Avocat Ionescu</dc:creator><cp:lastModifiedBy>Avocat Ionescu</cp:lastModifiedBy></cp:coreProperties>',
        ),
      }),
    ),
  };
}

async function letterPdf() {
  const doc = await PDFDocument.create();
  doc.setAuthor('Jane Doe');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595, 842]).drawText('Claimant: Mr. John Smith, SSN 123-45-6789, john.smith@example.com', { x: 50, y: 760, size: 11, font });
  doc.addPage([595, 842]).drawText('Nothing personal on this page.', { x: 50, y: 760, size: 11, font });
  return { name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

test.describe('Document anonymizer', () => {
  test('finds personal data in pasted text and replaces it with consistent labels', async ({ page }) => {
    // Given a Romanian claim pasted as text
    await page.goto('/document-anonymizer');
    await page.getByLabel('Or paste text').fill(TEXT);
    await page.getByRole('button', { name: 'Find personal data' }).click();

    // Then the name, address, CNP, phone, e-mail and IBAN are highlighted, and the law number is not
    const marks = page.locator('.anon-review .anon-mark');
    await expect(page.locator('.anon-mark--person').first()).toHaveText('POPESCU ION');
    await expect(page.locator('.anon-mark--idNumber')).toHaveText(['1800101125801']);
    await expect(page.locator('.anon-mark--phone')).toHaveText(['0722 123 456']);
    await expect(page.locator('.anon-mark--email')).toHaveText(['ion.popescu@gmail.com']);
    await expect(page.locator('.anon-mark--bank')).toHaveText(['RO49 AAAA 1B31 0075 9384 0000']);
    await expect(page.locator('.anon-mark--address').first()).toContainText('str. Avram Iancu nr. 12');
    await expect(marks.filter({ hasText: '134/2010' })).toHaveCount(0);

    // When the result is shown
    await page.getByText('Result', { exact: true }).click();

    // Then both mentions of the person share one label
    const result = page.locator('.anon-review--result');
    await expect(result).toContainText('Subsemnatul [Person 1], domiciliat în [Address 1]');
    await expect(result).toContainText('Reclamantul [Person 1] a cerut');
    await expect(result).toContainText('CNP [ID 1]');
    await expect(result).not.toContainText('1800101125801');

    // When the phone number is kept and the plain text downloaded
    await page.getByText('Found data', { exact: true }).click();
    await page.locator('.anon-mark--phone').click();
    await expect(page.locator('.anon-mark--phone')).toHaveClass(/anon-mark--off/);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download text' }).click();
    const text = await readFile(await (await download).path(), 'utf8');

    // Then only the phone number is left
    expect(text).toContain('tel. 0722 123 456');
    expect(text).not.toContain('POPESCU');
    expect(text).not.toContain('gmail');
  });

  test('hides extra words selected by hand everywhere', async ({ page }) => {
    // Given a text with a nickname no rule knows
    await page.goto('/document-anonymizer');
    await page.getByLabel('Or paste text').fill('Martorul l-a numit pe Bebe. Toată lumea îl știa pe bebe din cartier.');
    await page.getByRole('button', { name: 'Find personal data' }).click();

    // When the nickname is added
    await page.getByLabel('Word or phrase to hide').fill('Bebe');
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    // Then both mentions are hidden, whatever their case
    await expect(page.locator('.anon-mark--custom')).toHaveText(['Bebe', 'bebe']);
  });

  test('anonymizes a Word file in place, even a name split across runs', async ({ page }) => {
    // Given a .docx where the name is in two differently formatted runs
    await page.goto('/document-anonymizer');
    await page.locator('input[type="file"]').setInputFiles(docxWithSplitName());
    await expect(page.locator('.anon-mark--person')).toHaveText(['Vasile Dumitrescu']);

    // When it is downloaded with initials
    await page.getByText('Initials', { exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download Word document' }).click();
    const files = unzipSync(new Uint8Array(await readFile(await (await download).path())));

    // Then the text is replaced inside the runs, formatting kept, and the author removed
    const xml = strFromU8(files['word/document.xml']);
    expect(xml).not.toContain('Vasile');
    expect(xml).not.toContain('Dumitrescu');
    expect(xml).not.toContain('2900101125806');
    expect(xml).toContain('V.D.');
    expect(xml).toContain('<w:b/>');
    expect(xml).toContain('12.03.2024');
    expect(strFromU8(files['docProps/core.xml'])).not.toContain('Ionescu');
  });

  test('truly redacts a PDF: the page with data becomes an image, the rest stays text', async ({ page }) => {
    // Given a two-page PDF letter
    await page.goto('/document-anonymizer');
    await page.locator('input[type="file"]').setInputFiles(await letterPdf());
    await expect(page.locator('.anon-mark--person')).toHaveText(['John Smith']);
    await expect(page.locator('.anon-mark--idNumber')).toHaveText(['123-45-6789']);

    // When it is downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const buffer = await readFile(await (await download).path());

    // Then nothing of page 1 can be read back, page 2 is untouched, and the author is gone
    const pages = await pdfText(buffer);
    expect(pages[0]).not.toContain('Smith');
    expect(pages[0]).not.toContain('6789');
    expect(pages[1]).toContain('Nothing personal on this page.');
    const doc = await PDFDocument.load(buffer);
    expect(doc.getAuthor() ?? '').toBe('');
  });
});
