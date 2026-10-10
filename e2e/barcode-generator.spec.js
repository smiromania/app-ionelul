import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Barcode generator', () => {
  test('adds the EAN-13 check digit and the code scans back', async ({ page }) => {
    // Given an EAN-13 typed with 12 digits, after a wrong check digit was rejected
    await page.goto('/barcode-generator');
    await page.getByLabel('Barcode type').selectOption('ean13');
    await page.getByLabel('Value', { exact: true }).fill('5941234567890');
    await expect(page.getByRole('alert')).toContainText('The check digit (last digit) is wrong.');
    await page.getByLabel('Value', { exact: true }).fill('594123456789');
    await expect(page.getByRole('alert')).toHaveCount(0);

    // When it is downloaded as PNG and read by the scanner
    await page.getByLabel('Format', { exact: true }).selectOption('png');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const file = await download;
    const png = await downloaded(file);
    await page.goto('/qr-scanner');
    await page.getByRole('tab', { name: 'Image' }).click();
    await page.locator('input[type="file"]:not([capture])').setInputFiles({ name: file.suggestedFilename(), mimeType: 'image/png', buffer: png });

    // Then the scanned number carries the computed check digit 9
    await expect(page.locator('.scan-raw')).toHaveText('5941234567899');
    await expect(page.locator('.scan-result__meta')).toContainText('EAN-13');
  });
});
