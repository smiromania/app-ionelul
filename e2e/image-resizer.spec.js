import { jxlFile, pngFile } from './support/files.js';
import { downloaded, imageInfo, jxlInfo, near } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Image resizer', () => {
  test('fits an image in a box keeping its proportions', async ({ page }) => {
    // Given a 400×300 photo and proportions kept
    await page.goto('/image-resizer');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(400, 300, [30, 120, 60], 'photo.png'));
    await expect(page.getByRole('button', { name: 'Keep proportions' })).toHaveAttribute('aria-pressed', 'true');

    // When only the width is set to 200 px
    await page.getByLabel('Width (px)').fill('200');
    await page.getByLabel('Height (px)').fill('');

    // Then the result is 200×150 and named after its size
    const row = page.locator('.img-row');
    await expect(row.locator('.img-row__meta')).toContainText('200×150');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('photo-200x150.png');
    }).toPass();
    expect(await imageInfo(page, await downloaded(file))).toMatchObject({ type: 'png', width: 200, height: 150 });
  });

  test('sharpens the resized image', async ({ page }) => {
    // Given a 400×300 photo with a dark left half and a light right half, halved in width
    await page.goto('/image-resizer');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(400, 300, [60, 60, 60], 'margine.png', [180, 180, 180]));
    await page.getByLabel('Width (px)').fill('200');
    await page.getByLabel('Height (px)').fill('');

    // When the sharpness is turned up
    await page.getByLabel('Sharpness').fill('100');

    // Then the light side of the edge is brighter, while flat areas stay as they were
    const row = page.locator('.img-row');
    await expect(row.locator('.img-row__meta')).toContainText('200×150');
    let info;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      info = await imageInfo(page, await downloaded(await download));
      expect(info.center[0]).toBeGreaterThan(200);
    }).toPass();
    expect(near(info.corner, [60, 60, 60, 255], 2)).toBe(true);
  });

  test('keeps a JPEG XL image in its own format', async ({ page }) => {
    // Given a 300×200 JPEG XL image and the output left as the original format
    await page.goto('/image-resizer');
    await page.locator('input[type="file"]').first().setInputFiles(jxlFile('sky.jxl'));

    // When only the width is set to 150 px
    await page.getByLabel('Width (px)').fill('150');
    await page.getByLabel('Height (px)').fill('');

    // Then the result is a 150×100 JPEG XL of the same colour
    const row = page.locator('.img-row');
    await expect(row.locator('.img-row__meta')).toContainText('150×100');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('sky-150x100.jxl');
    }).toPass();
    const info = await jxlInfo(await downloaded(file));
    expect(info).toMatchObject({ type: 'jxl', width: 150, height: 100 });
    expect(near(info.center, [40, 120, 200])).toBe(true);
  });
});
