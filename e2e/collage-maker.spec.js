import { pngFile } from './support/files.js';
import { downloaded, imageInfo, near, pixelAt } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Collage maker', () => {
  test('lays two photos side by side on a story-sized canvas', async ({ page }) => {
    // Given a red and a blue photo
    await page.goto('/collage-maker');
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(400, 600, [220, 30, 30], 'red.png'), pngFile(400, 600, [30, 60, 220], 'blue.png')]);

    // When they are put in columns on a 9:16 story with no spacing, as PNG
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByLabel('Shape', { exact: true }).selectOption('story');
    await page.getByLabel('Spacing', { exact: true }).fill('0');
    await page.getByLabel('Rounded corners', { exact: true }).fill('0');
    await page.getByLabel('Format', { exact: true }).selectOption('png');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const file = await download;
    const collage = await downloaded(file);

    // Then the canvas is 1350×2400 with red on the left and blue on the right
    expect(file.suggestedFilename()).toBe('collage.png');
    expect(await imageInfo(page, collage)).toMatchObject({ type: 'png', width: 1350, height: 2400 });
    expect(near(await pixelAt(page, collage, 0.25, 0.5), [220, 30, 30])).toBe(true);
    expect(near(await pixelAt(page, collage, 0.75, 0.5), [30, 60, 220])).toBe(true);
  });

  test('builds a full-size A4 collage from 24 MP phone photos', async ({ page }) => {
    // Given two 24 MP photos, the size an iPhone 15 takes
    await page.goto('/collage-maker');
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(5712, 4284, [220, 30, 30], 'a.png'), pngFile(5712, 4284, [30, 60, 220], 'b.png')]);

    // When they are put in rows on an A4 page and saved as PNG
    await page.getByRole('button', { name: 'Rows' }).click();
    await page.getByLabel('Shape', { exact: true }).selectOption('a4');
    await page.getByLabel('Spacing', { exact: true }).fill('0');
    await page.getByLabel('Format', { exact: true }).selectOption('png');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const collage = await downloaded(await download);

    // Then the page is A4 at 300 dpi with each photo in its half
    expect(await imageInfo(page, collage)).toMatchObject({ type: 'png', width: 2480, height: 3508 });
    expect(near(await pixelAt(page, collage, 0.5, 0.25), [220, 30, 30])).toBe(true);
    expect(near(await pixelAt(page, collage, 0.5, 0.75), [30, 60, 220])).toBe(true);
  });
});
