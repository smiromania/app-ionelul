import { downloaded } from './support/images.js';
import { pngFile } from './support/files.js';
import { expect, test } from './fixtures.js';

/**
 * Stand in for the AI workers, whose models the offline runs cannot
 * download: "Florence-2" names the picture's size and the detail asked for,
 * and the "translator" shouts it back.
 */
const FAKE_CAPTION = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'caption') return;
  self.postMessage({ type: 'result', id: data.id, text: 'A picture ' + data.width + ' by ' + data.height + ' (' + data.detail + ')' });
});
`;
const FAKE_TRANSLATOR = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'translate') return;
  self.postMessage({ type: 'result', id: data.id, chunks: data.chunks.map((chunk) => chunk.toUpperCase()) });
});
`;

test.describe('Alt text generator', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (/\.type===`caption`/.test(body)) await route.fulfill({ response, body: FAKE_CAPTION });
      else if (/\.type[!=]==`translate`/.test(body)) await route.fulfill({ response, body: FAKE_TRANSLATOR });
      else await route.fulfill({ response, body });
    });
    await page.goto('/alt-text-generator');
  });

  test('describes several images and exports the alt text as CSV', async ({ page }) => {
    // Given two images, described in English
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(1600, 1200, [10, 120, 200], 'sea.png'), pngFile(300, 200, [20, 160, 40], 'grass.png')]);
    await page.locator('#alt-language').selectOption('en');
    await page.getByRole('button', { name: 'Write alt text' }).click();

    // Then each gets its own description, from a copy at most 768 px wide
    await expect(page.getByLabel('Alt text for sea.png')).toHaveValue('A picture 768 by 576 (short)');
    await expect(page.getByLabel('Alt text for grass.png')).toHaveValue('A picture 300 by 200 (short)');

    // And an edited description goes into the CSV
    await page.getByLabel('Alt text for grass.png').fill('Fresh "green" grass');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('alt-text.csv');
    expect((await downloaded(file)).toString('utf8')).toBe('file,alt\n"sea.png","A picture 768 by 576 (short)"\n"grass.png","Fresh ""green"" grass"');
  });

  test('translates the description into the chosen language', async ({ page }) => {
    // Given a detailed description in Romanian
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(64, 48, [200, 40, 40], 'logo.png'));
    await page.getByText('Detailed', { exact: true }).click();
    await page.locator('#alt-language').selectOption('ro');
    await page.getByRole('button', { name: 'Write alt text' }).click();

    // Then the English description has gone through the translator
    await expect(page.getByLabel('Alt text for logo.png')).toHaveValue('A PICTURE 64 BY 48 (DETAILED)');
  });
});
