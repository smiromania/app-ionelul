import { pngFile } from './support/files.js';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Image to SVG', () => {
  test('traces a two-colour logo into an SVG with both colours', async ({ page }) => {
    // Given a logo that is red on the left and blue on the right
    await page.goto('/image-to-svg');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(200, 100, [220, 30, 30], 'logo.png', [30, 60, 220]));

    // When it is traced and downloaded
    await expect(page.getByText(/ · \d+ shapes$/)).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download SVG' }).click();
    const file = await download;
    const svg = (await downloaded(file)).toString('utf8');

    // Then the SVG keeps the picture's frame and draws one shape per colour
    expect(file.suggestedFilename()).toBe('logo.svg');
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 200 100"/);
    const fills = [...svg.matchAll(/<path fill="([^"]+)"/g)].map((m) => m[1]);
    expect(fills).toEqual(expect.arrayContaining(['rgb(220,30,30)', 'rgb(30,60,220)']));
  });
});
