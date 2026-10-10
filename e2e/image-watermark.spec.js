import { unzipSync } from 'fflate';
import { pngFile } from './support/files.js';
import { changedShare, downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const DARK = [20, 20, 20];

test.describe('Image watermark', () => {
  test('tiles a text watermark over a batch and zips the results', async ({ page }) => {
    // Given two dark photos in the watermark tool
    await page.goto('/image-watermark');
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(400, 300, DARK, 'one.png'), pngFile(300, 400, DARK, 'two.png')]);

    // When a tiled text mark at full opacity is applied
    await page.getByLabel('Watermark text').fill('CONFIDENȚIAL');
    await page.getByLabel('Opacity').fill('100');
    await page.getByLabel('Repeat across the image').check();
    const zipButton = page.getByRole('button', { name: 'Download all (2) as ZIP' });
    await expect(zipButton).toBeEnabled();

    // Then both images come back marked across their surface
    await expect(async () => {
      const download = page.waitForEvent('download');
      await zipButton.click();
      const files = unzipSync(await downloaded(await download));
      expect(Object.keys(files).sort()).toEqual(['one-watermark.png', 'two-watermark.png']);
      for (const bytes of Object.values(files)) expect(await changedShare(page, Buffer.from(bytes), DARK)).toBeGreaterThan(0.03);
    }).toPass();
  });
});
