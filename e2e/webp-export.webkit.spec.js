import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

/** RIFF....WEBP, the WebP signature: proves the bytes are WebP, not just named .webp. */
const isWebp = (bytes) => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';

test.describe('WebP export in Safari', () => {
  test('QR generator saves real WebP', async ({ page }) => {
    // Given a QR code for a link
    await page.goto('/qr-generator');
    await page.getByLabel('Website address').fill('app.ionelul.com');

    // When it is downloaded as WebP
    await page.getByLabel('Format', { exact: true }).selectOption('webp');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download WEBP' }).click();
    const file = await download;

    // Then the file is WebP inside as well as by name
    expect(file.suggestedFilename()).toBe('qr-url.webp');
    expect(isWebp(await downloaded(file))).toBe(true);
  });
});
