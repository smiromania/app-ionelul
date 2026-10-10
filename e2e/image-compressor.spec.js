import { downloaded, imageInfo, noisePng } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Image compressor', () => {
  test('finds a quality that fits a WebP under the target size', async ({ page }) => {
    // Given a large, noisy photo
    await page.goto('/image-compressor');
    const photo = await noisePng(page, 800, 600);
    expect(photo.length).toBeGreaterThan(1_000_000);
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: photo });

    // When it is compressed to WebP with a 300 kB target
    await page.getByLabel('Format').selectOption('webp');
    await page.getByText('Target size', { exact: true }).click();
    await page.getByLabel('Maximum size (kB)').fill('300');

    // Then the download is a WebP of the same size under 300 kB
    const row = page.locator('.img-row');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('noise-min.webp');
      expect((await downloaded(file)).length).toBeLessThanOrEqual(300 * 1024);
    }).toPass({ timeout: 30_000 });
    expect(await imageInfo(page, await downloaded(file))).toMatchObject({ type: 'webp', width: 800, height: 600 });
    await expect(page.getByText(/^Quality used: \d+%$/)).toBeVisible();
  });
});
