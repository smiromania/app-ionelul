import { jxlFile, pngFile } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Colour palette', () => {
  test('extracts the two colours of an image with their shares', async ({ page }) => {
    // Given an image that is half red and half blue
    await page.goto('/color-palette');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(200, 100, [220, 30, 30], 'flag.png', [30, 60, 220]));

    // When a palette of two colours is asked for, exported as a HEX list
    await page.getByLabel('Number of colours').fill('2');
    await page.getByText('HEX list', { exact: true }).click();

    // Then both colours appear with half of the picture each
    const swatches = page.locator('.cp-swatch');
    await expect(swatches).toHaveCount(2);
    await expect(swatches.locator('span')).toHaveText(['50%', '50%']);
    const hexes = (await page.locator('.cp-code').first().innerText()).trim().split(/\s+/).sort();
    expect(hexes).toEqual(['#1e3cdc', '#dc1e1e']);
  });

  test('reads the colours of a JPEG XL image', async ({ page }) => {
    // Given a solid blue JPEG XL image
    await page.goto('/color-palette');
    await page.locator('input[type="file"]').first().setInputFiles(jxlFile());

    // When the palette is exported as a HEX list
    await page.getByText('HEX list', { exact: true }).click();

    // Then the image's blue is in it
    await expect(page.locator('.cp-code').first()).toContainText('#2878c8');
  });
});
