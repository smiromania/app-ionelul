import { pngFile } from './support/files.js';
import { downloaded, imageInfo, near } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Photo editor', () => {
  test('sharpens the edges of a photo', async ({ page }) => {
    // Given a photo with a dark left half and a light right half, saved as PNG
    await page.goto('/photo-editor');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(400, 300, [60, 60, 60], 'margine.png', [180, 180, 180]));
    await page.getByLabel('Format', { exact: true }).selectOption('png');

    // When the sharpness is turned up and the photo is downloaded
    await page.getByLabel('Sharpness').fill('100');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const info = await imageInfo(page, await downloaded(await download));

    // Then the light side of the edge is brighter, while flat areas stay as they were
    expect(info.center[0]).toBeGreaterThan(200);
    expect(near(info.corner, [60, 60, 60, 255], 2)).toBe(true);
  });
});
