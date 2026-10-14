import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { pdfText } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Letter generator', () => {
  test('writes a GDPR access request and saves it as PDF', async ({ page }) => {
    // Given an access request in English
    await page.goto('/letter-generator');
    await page.getByLabel('Your name or company').fill('Jane Doe');
    await page.getByLabel('Company or person').fill('Example Ltd');
    await page.getByLabel('Customer or account number').fill('C-42');
    await page.getByLabel('Place').fill('London');
    await page.getByLabel('Date', { exact: true }).fill('2026-10-13');

    // Then the preview cites Article 15 and the reference
    const paper = page.locator('.lt-paper');
    await expect(paper).toContainText('Request for access to personal data (Article 15 GDPR)');
    await expect(paper).toContainText('my customer or account number with you is C-42');
    await expect(paper).toContainText('London, October 13, 2026');

    // When it is downloaded as PDF
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const [text] = await pdfText(await readFile(await (await download).path()));

    // Then the PDF holds the letter
    expect(text).toContain('Jane Doe');
    expect(text).toContain('Article 15');
  });

  test('writes a Romanian formal notice in Word with the amount formatted', async ({ page }) => {
    // Given a formal notice whose document language is Romanian
    await page.goto('/letter-generator');
    await page.getByLabel('Document', { exact: true }).selectOption('formalNotice');
    await page.getByLabel('Language of the document').selectOption('ro');
    await page.getByLabel('Your name or company').fill('Ion Popescu');
    await page.getByLabel('Company or person').fill('SC Exemplu SRL');
    await page.getByLabel('Amount owed').fill('1250.5');
    await page.getByLabel('Owed under').fill('facturii nr. 123 din 1 august 2026');
    await page.getByLabel('Due date').fill('2026-09-01');

    // Then the letter cites art. 1522 Civil Code and art. 1014 CPC
    const paper = page.locator('.lt-paper');
    await expect(paper).toContainText('1.250,50 RON');
    await expect(paper).toContainText('art. 1522 din Codul civil');
    await expect(paper).toContainText('în termen de 15 zile');

    // When it is downloaded as Word
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download Word' }).click();
    const xml = strFromU8(unzipSync(new Uint8Array(await readFile(await (await download).path())))['word/document.xml']);

    // Then the .docx has the text
    expect(xml).toContain('Ion Popescu');
    expect(xml).toContain('art. 1014 din Codul de procedură civilă');
  });

  test('shows only the ticked grounds of an erasure request, in German', async ({ page }) => {
    await page.goto('/letter-generator');
    await page.getByLabel('Document', { exact: true }).selectOption('gdprErasure');
    await page.getByLabel('Language of the document').selectOption('de');
    await page.getByLabel('I withdraw my consent').check();
    await page.getByLabel('The data are no longer needed').uncheck();

    const paper = page.locator('.lt-paper');
    await expect(paper).toContainText('DSGVO');
    await expect(paper.locator('li')).toHaveCount(1);
  });

  test('turns a power of attorney into a deed without an addressee', async ({ page }) => {
    await page.goto('/letter-generator');
    await page.getByLabel('Document', { exact: true }).selectOption('powerOfAttorney');
    await page.getByLabel('Your name or company').fill('Jane Doe');
    await page.getByLabel('Authorised person').fill('John Roe');
    await page.getByLabel('What they may do').fill('collect my passport');

    await expect(page.getByText('Company or person')).toHaveCount(0);
    await expect(page.locator('.lt-title')).toHaveText('Power of attorney');
    await expect(page.locator('.lt-paper')).toContainText('hereby appoint');
    await expect(page.locator('.lt-paper')).toContainText('collect my passport');
  });
});
