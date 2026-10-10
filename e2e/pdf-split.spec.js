import { pdfFile } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('PDF split', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/pdf-tools');
    await page.locator('input[type="file"]').first().setInputFiles(await pdfFile(5));
    await expect(page.getByText('5 pages')).toBeVisible();
    await page.getByRole('button', { name: 'Split', exact: true }).click();
  });

  test('rejects two page numbers without a dash', async ({ page }) => {
    // Given a 5-page PDF in the split tool

    // When the ranges miss the dash between two numbers
    await page.getByLabel('Ranges', { exact: true }).fill('1 3');

    // Then the ranges are flagged instead of silently splitting page 1
    await expect(page.getByText('Check the ranges: use page numbers between 1 and 5.')).toBeVisible();
    await expect(page.getByText(/This will create \d+ files?\./)).toHaveCount(0);
  });

  test('counts one file per valid range', async ({ page }) => {
    // Given a 5-page PDF in the split tool

    // When valid ranges are typed
    await page.getByLabel('Ranges', { exact: true }).fill('1-3, 5');

    // Then one file per range is announced
    await expect(page.getByText('This will create 2 files.')).toBeVisible();
  });
});
