import { pngFile } from './support/files.js';
import { changedShare, downloaded, imageInfo } from './support/images.js';
import { expect, test } from './fixtures.js';

const DARK = [20, 20, 20];

test.describe('Text on image', () => {
  test('writes the top caption and leaves out an emptied bottom one', async ({ page }) => {
    // Given a dark photo with the two meme captions
    await page.goto('/text-on-image');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(800, 600, DARK, 'poza.png'));

    // When the top caption reads "BUNĂ ZIUA", the bottom one is emptied and the photo is saved as PNG
    await page.getByLabel('Text', { exact: true }).fill('BUNĂ ZIUA');
    await page.getByRole('button', { name: 'BOTTOM TEXT' }).click();
    await page.getByLabel('Text', { exact: true }).fill('');
    await page.getByLabel('Format', { exact: true }).selectOption('png');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const file = await download;
    const photo = await downloaded(file);

    // Then only the top band carries text, on the full-size image
    expect(file.suggestedFilename()).toBe('poza-text.png');
    expect(await imageInfo(page, photo)).toMatchObject({ type: 'png', width: 800, height: 600 });
    expect(await changedShare(page, photo, DARK, { band: [0, 0.25] })).toBeGreaterThan(0.02);
    expect(await changedShare(page, photo, DARK, { band: [0.75, 1] })).toBe(0);
  });
});
