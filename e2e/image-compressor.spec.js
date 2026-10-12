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

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

    test('drags the before/after split with a finger from anywhere on the image', async ({ page }) => {
      // Given a compressed photo in the before/after view
      await page.goto('/image-compressor');
      const photo = await noisePng(page, 400, 300);
      await page.locator('input[type="file"]').first().setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: photo });
      const slider = page.getByRole('slider', { name: 'Before / after' });
      await expect(slider).toHaveValue('50');
      const box = await page.locator('.img-compare').boundingBox();
      const y = Math.round(box.y + box.height / 2);
      const at = (fraction) => Math.round(box.x + box.width * fraction);

      // When a finger lands at 20%, away from the divider, and drags to 80%
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
      await touch('touchStart', at(0.2));
      for (const fraction of [0.35, 0.5, 0.65, 0.8]) await touch('touchMove', at(fraction));
      await touch('touchEnd');

      // Then the split follows the finger
      await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(75);
      await expect(page.locator('.img-compare')).toHaveAttribute('style', /--split: 8\d/);
    });
  });
});
