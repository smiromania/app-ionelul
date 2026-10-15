import { readFile } from 'node:fs/promises';
import { jxlFile, pdfPageSizes, pngFile } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Images to PDF', () => {
  test('makes one A4 page per image, turned to follow each image', async ({ page }) => {
    // Given a landscape and a portrait image
    await page.goto('/images-to-pdf');
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(400, 200, [200, 40, 40], 'wide.png'), pngFile(200, 400, [40, 40, 200], 'tall.png')]);

    // When they are saved as an A4 PDF with automatic orientation
    await page.getByLabel('Page size').selectOption('a4');
    await page.getByLabel('Orientation').selectOption('auto');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF (2 pages)' }).click();

    // Then page 1 is A4 landscape and page 2 is A4 portrait
    expect(await pdfPageSizes(await readFile(await (await download).path()))).toEqual([
      [842, 595],
      [595, 842],
    ]);
  });

  test('puts a JPEG XL image on a page', async ({ page }) => {
    // Given a landscape JPEG XL image
    await page.goto('/images-to-pdf');
    await page.locator('input[type="file"]').first().setInputFiles(jxlFile());

    // When it is saved as an A4 PDF with automatic orientation
    await page.getByLabel('Page size').selectOption('a4');
    await page.getByLabel('Orientation').selectOption('auto');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /^Download PDF/ }).click();

    // Then the PDF has one A4 landscape page
    expect(await pdfPageSizes(await readFile(await (await download).path()))).toEqual([[842, 595]]);
  });
});
