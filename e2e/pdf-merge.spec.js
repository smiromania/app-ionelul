import { readFile } from 'node:fs/promises';
import { pdfFile, pdfText } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('PDF merge', () => {
  test('merges two files in order without a deleted page', async ({ page }) => {
    // Given two PDFs added to the workspace
    await page.goto('/pdf-tools');
    await page.locator('input[type="file"]').first().setInputFiles([await pdfFile(3, 'a.pdf', 'Alpha'), await pdfFile(2, 'b.pdf', 'Beta')]);
    await expect(page.getByText('3 pages')).toBeVisible();
    await expect(page.getByText('2 pages')).toBeVisible();

    // When the second page is deleted and the result is downloaded
    await page.getByRole('button', { name: 'Delete page 2' }).click();
    await page.getByRole('button', { name: 'Merge & organize' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const pages = await pdfText(await readFile(await (await download).path()));

    // Then the merged PDF keeps the remaining pages in order
    expect(pages).toEqual(['Alpha 1', 'Alpha 3', 'Beta 1', 'Beta 2']);
  });
});
