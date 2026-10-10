import { downloaded, imageInfo } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Logo maker', () => {
  test('exports a valid SVG and a transparent PNG for a name with & and diacritics', async ({ page }) => {
    // Given a brand name with an ampersand and Romanian letters
    await page.goto('/logo-maker');
    await page.getByLabel('Brand name', { exact: true }).fill('Brutăria & Fiii');
    await page.getByLabel('Tagline', { exact: true }).fill('din 1990');
    await page.getByLabel('Transparent background').check();

    // When the SVG and the PNG are downloaded
    const svgDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download SVG' }).click();
    const svgFile = await svgDownload;
    const svg = (await downloaded(svgFile)).toString('utf8');
    const pngDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const pngFile = await pngDownload;
    const png = await imageInfo(page, await downloaded(pngFile));

    // Then the SVG parses as XML with the escaped name, and the PNG is see-through
    expect(svgFile.suggestedFilename()).toBe('brutăria-fiii.svg');
    expect(pngFile.suggestedFilename()).toBe('brutăria-fiii.png');
    const parsed = await page.evaluate((markup) => {
      const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
      return { error: !!doc.querySelector('parsererror'), texts: [...doc.querySelectorAll('text')].map((node) => node.textContent) };
    }, svg);
    expect(parsed.error).toBe(false);
    expect(parsed.texts).toEqual(expect.arrayContaining(['Brutăria & Fiii', 'din 1990']));
    expect(png.type).toBe('png');
    expect(png.corner[3]).toBe(0);
  });
});
