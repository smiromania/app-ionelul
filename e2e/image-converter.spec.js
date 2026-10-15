import { jxlFile, pngFile } from './support/files.js';
import { downloaded, imageInfo, jxlInfo, near } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Image converter', () => {
  test('converts a PNG to JPG keeping size and colour', async ({ page }) => {
    // Given a red PNG in the converter
    await page.goto('/image-converter');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(300, 200, [200, 40, 40], 'logo.png'));

    // When JPG is chosen and the result is downloaded
    await page.getByRole('radio', { name: /^JPG/ }).click();
    const row = page.locator('.img-row');
    await expect(row.locator('.img-row__meta')).toContainText('300×200');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('logo.jpg');
    }).toPass();
    const info = await imageInfo(page, await downloaded(file));

    // Then it is a JPEG of the same size and colour, named after the original
    expect(info).toMatchObject({ type: 'jpeg', width: 300, height: 200 });
    expect(near(info.center, [200, 40, 40])).toBe(true);
  });

  test('converts a JPEG XL image to PNG', async ({ page }) => {
    // Given a blue JPEG XL image in the converter
    await page.goto('/image-converter');
    await page.locator('input[type="file"]').first().setInputFiles(jxlFile('sky.jxl'));

    // When PNG is chosen and the result is downloaded
    await page.getByRole('radio', { name: /^PNG/ }).click();
    const row = page.locator('.img-row');
    await expect(row.locator('.img-row__meta')).toContainText('300×200');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('sky.png');
    }).toPass();
    const info = await imageInfo(page, await downloaded(file));

    // Then it is a PNG of the same size and colour
    expect(info).toMatchObject({ type: 'png', width: 300, height: 200 });
    expect(near(info.center, [40, 120, 200])).toBe(true);
  });

  test('converts a PNG to JPEG XL keeping size and colour', async ({ page }) => {
    // Given a green PNG in the converter
    await page.goto('/image-converter');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(240, 160, [30, 150, 60], 'leaf.png'));

    // When JPEG XL is chosen and the result is downloaded
    await page.getByRole('radio', { name: /^JPEG XL/ }).click();
    const row = page.locator('.img-row');
    await expect(row.locator('.img-row__meta')).toContainText('240×160');
    let file;
    await expect(async () => {
      const download = page.waitForEvent('download');
      await row.getByRole('button', { name: 'Download' }).click();
      file = await download;
      expect(file.suggestedFilename()).toBe('leaf.jxl');
    }).toPass();
    const info = await jxlInfo(await downloaded(file));

    // Then it is a JPEG XL of the same size and colour
    expect(info).toMatchObject({ type: 'jxl', width: 240, height: 160 });
    expect(near(info.center, [30, 150, 60])).toBe(true);
  });
});
