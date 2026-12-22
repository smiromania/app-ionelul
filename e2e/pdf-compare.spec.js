import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { pdfPageSizes, pngFile } from './support/files.js';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

async function textPdf(name, pages) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([595, 842]);
    lines.forEach((line, i) => page.drawText(line, { x: 60, y: 760 - i * 30, size: 18, font }));
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}
const OLD = [['The rent is 400 euro a month.', 'It is paid on day five.', 'The deposit is one month.'], ['Signed in Cluj.']];
const NEW = [['The rent is 450 euro a month.', 'It is paid on day five.'], ['The deposit is one month.', 'Pets are not allowed.', 'Signed in Cluj.']];

async function compare(page, before, after) {
  await page.goto('/pdf-compare');
  await page.locator('input[type="file"]').setInputFiles([await textPdf('old.pdf', before), await textPdf('new.pdf', after)]);
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
}

test.describe('Compare PDF', () => {
  test('lists what changed and ignores text that only moved to the next page', async ({ page }) => {
    // Given two versions of a contract, When they are compared
    await compare(page, OLD, NEW);

    // Then only the new amount and the new sentence are changes
    await expect(page.getByRole('heading', { name: 'Changes found: 2' })).toBeVisible();
    const list = page.locator('.pcmp-list li');
    await expect(list).toHaveCount(2);
    await expect(list.nth(0)).toContainText('Changed');
    await expect(list.nth(0).locator('del')).toHaveText('400');
    await expect(list.nth(0).locator('ins')).toHaveText('450');
    await expect(list.nth(1)).toContainText('Added · Page 2 of 2');
    await expect(list.nth(1).locator('ins')).toHaveText('Pets are not allowed.');
  });

  test('marks the changed word on both pages', async ({ page }) => {
    // Given a compared contract
    await compare(page, OLD, NEW);

    // When the new amount is selected
    await page.locator('.pcmp-list button').first().click();
    await expect(page.locator('.pcmp-page')).toHaveCount(2);

    // Then the old page has a red area and the new page a green one, apart from the coloured edges of smoothed letters
    const tints = (index) =>
      page.locator('.pcmp-page').nth(index).evaluate((canvas) => {
        const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        let red = 0;
        let green = 0;
        const row = canvas.width * 4;
        const same = (i) => [4, 8, 12, row, row * 2].every((next) => [0, 1, 2].every((c) => data[i + c] === data[i + next + c]));
        for (let i = 0; i < data.length - row * 2 - 12; i += 4) {
          if (Math.abs(data[i] - data[i + 1]) < 30 || !same(i)) continue;
          if (data[i] > data[i + 1]) red++;
          else green++;
        }
        return { red, green };
      });
    await expect.poll(async () => (await tints(0)).red).toBeGreaterThan(200);
    await expect.poll(async () => (await tints(1)).green).toBeGreaterThan(200);
    expect((await tints(0)).green).toBe(0);
    expect((await tints(1)).red).toBe(0);
  });

  test('says so when the text is the same', async ({ page }) => {
    // Given the same document twice, When it is compared
    await compare(page, OLD, OLD);

    // Then no change is reported
    await expect(page.getByRole('heading', { name: 'The text is the same' })).toBeVisible();
    await expect(page.getByText('100% of the words are the same.')).toBeVisible();
  });

  test('can ignore letter case and punctuation', async ({ page }) => {
    // Given two versions that differ in case and in a comma
    await compare(page, [['Payment, in cash']], [['PAYMENT in cash']]);
    await expect(page.getByRole('heading', { name: 'Changes found: 1' })).toBeVisible();

    // When both are ignored
    await page.getByLabel('Ignore upper and lower case').check();
    await page.getByLabel('Ignore punctuation').check();

    // Then the text counts as the same
    await expect(page.getByRole('heading', { name: 'The text is the same' })).toBeVisible();
  });

  test('downloads the report and the list of changes', async ({ page }) => {
    // Given a compared contract
    await compare(page, OLD, NEW);
    await expect(page.locator('.pcmp-list li')).toHaveCount(2);

    // When the report is downloaded
    let download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'PDF with changes marked' }).click();
    const report = await downloaded(await download);

    // Then it has one landscape sheet per pair of pages
    expect(await pdfPageSizes(report)).toEqual([
      [842, 595],
      [842, 595],
    ]);

    // And the list opens in a spreadsheet
    download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'List of changes (CSV)' }).click();
    expect((await downloaded(await download)).toString('utf8')).toContain('"1","Changed","1","1","400","450"');
  });

  test('shows differences in pictures with the overlay', async ({ page }) => {
    // Given two PDFs without text, one with a drawing
    const make = async (name, draw) => {
      const doc = await PDFDocument.create();
      const sheet = doc.addPage([400, 400]);
      if (draw) sheet.drawImage(await doc.embedPng(pngFile(50, 50, [0, 0, 0]).buffer), { x: 100, y: 100, width: 200, height: 200 });
      return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
    };
    await page.goto('/pdf-compare');
    await page.locator('input[type="file"]').setInputFiles([await make('a.pdf', false), await make('b.pdf', true)]);
    await page.getByLabel('Read scanned pages (OCR)').uncheck();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByText('Pages without text that were not compared: 2.')).toBeVisible();

    // When the overlay is opened
    await page.getByRole('button', { name: 'Overlay' }).click();

    // Then the drawing shows as new, on a quarter of the page
    await expect(page.getByText(/Different area: 2[45]/)).toBeVisible();
    const [r, g] = await page.locator('.pcmp-page').evaluate((canvas) => [...canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data]);
    expect(g).toBeGreaterThan(r + 50);
  });

  test('asks for the password of a protected file', async ({ page }) => {
    // Given a protected new version
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]).drawText('The rent is 450 euro.', { x: 60, y: 760, size: 18, font: await doc.embedFont(StandardFonts.Helvetica) });
    doc.encrypt({ userPassword: 'secret', ownerPassword: 'secret' });
    const locked = { name: 'locked.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
    await page.goto('/pdf-compare');
    await page.locator('input[type="file"]').setInputFiles([await textPdf('old.pdf', [['The rent is 400 euro.']]), locked]);
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('This PDF is protected.');

    // When the password is entered
    await page.getByLabel('Password').fill('secret');
    await page.getByRole('button', { name: 'Compare', exact: true }).click();

    // Then the files are compared
    await expect(page.locator('.pcmp-list del')).toHaveText('400');
  });
});
