import { pngFile } from './support/files.js';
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

  test('watermark tool saves real WebP', async ({ page }) => {
    // Given a photo in the watermark tool
    await page.goto('/image-watermark');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(400, 300, [20, 20, 20], 'poza.png'));

    // When WebP output is chosen and the result is downloaded
    await page.getByLabel('Format', { exact: true }).selectOption('webp');
    const row = page.locator('.img-row');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('poza-watermark.webp');
    }).toPass();

    // Then the file is WebP inside as well as by name
    expect(isWebp(await downloaded(file))).toBe(true);
  });

  test('photo editor saves real WebP', async ({ page }) => {
    // Given a photo in the editor
    await page.goto('/photo-editor');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(400, 300, [200, 120, 40], 'poza.png'));

    // When it is downloaded as WebP
    await page.getByLabel('Format', { exact: true }).selectOption('webp');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const file = await download;

    // Then the file is WebP inside as well as by name
    expect(file.suggestedFilename()).toBe('poza-edited.webp');
    expect(isWebp(await downloaded(file))).toBe(true);
  });

  test('collage maker saves real WebP', async ({ page }) => {
    // Given two photos in the collage maker
    await page.goto('/collage-maker');
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(400, 300, [220, 30, 30], 'a.png'), pngFile(400, 300, [30, 60, 220], 'b.png')]);

    // When the collage is downloaded as WebP
    await page.getByLabel('Format', { exact: true }).selectOption('webp');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const file = await download;

    // Then the file is WebP inside as well as by name
    expect(file.suggestedFilename()).toBe('collage.webp');
    expect(isWebp(await downloaded(file))).toBe(true);
  });

  test('text on image saves real WebP', async ({ page }) => {
    // Given a photo with the meme captions
    await page.goto('/text-on-image');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(400, 300, [20, 20, 20], 'poza.png'));

    // When it is downloaded as WebP
    await page.getByLabel('Format', { exact: true }).selectOption('webp');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const file = await download;

    // Then the file is WebP inside as well as by name
    expect(file.suggestedFilename()).toBe('poza-text.webp');
    expect(isWebp(await downloaded(file))).toBe(true);
  });
});
