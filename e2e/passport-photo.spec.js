import { fileURLToPath } from 'node:url';
import { downloaded, imageInfo, near } from './support/images.js';
import { expect, test } from './fixtures.js';

/** NASA portrait of Neil Armstrong (public domain), 480 × 600. */
const PORTRAIT = fileURLToPath(new URL('./support/media/portrait.jpg', import.meta.url));

/**
 * Stands in for the background segmenter, whose model the offline runs cannot
 * download: it takes only the 1024 px ImageData the page must send, and marks
 * everything below the top eighth of the picture as the person.
 */
const FAKE_SEGMENTER = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'segment') return;
  const { image } = data;
  if (!(image instanceof ImageData) || image.width !== 1024 || image.height !== 1024) {
    self.postMessage({ type: 'error', id: data.id, message: 'expected a 1024 px ImageData' });
    return;
  }
  const mask = new Uint8Array(image.width * image.height);
  mask.fill(255, image.width * Math.round(image.height / 8));
  self.postMessage({ type: 'result', id: data.id, width: image.width, height: image.height, mask }, [mask.buffer]);
});
`;

test.describe('Passport photo', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      await route.fulfill({ response, body: /ormbg/.test(body) ? FAKE_SEGMENTER : body });
    });
  });

  test('sizes the face and saves a 600 DPI photo on a white background', async ({ page }) => {
    // Given a portrait opened in the passport photo maker
    await page.goto('/passport-photo');
    await page.locator('input[type="file"]').first().setInputFiles(PORTRAIT);

    // Then the face is found, the background replaced and the checks shown
    await expect(page.getByRole('img', { name: 'Passport photo preview' })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.passport-checks li')).toHaveCount(4);
    await expect(page.locator('.passport-checks li.ok', { hasText: 'Head height' })).toBeVisible();

    // When the photo is downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download photo (600 DPI)' }).click();
    const file = await download;

    // Then it is a 35 × 45 mm JPEG at 600 DPI, white above the head
    expect(file.suggestedFilename()).toBe('photo-35x45mm.jpg');
    const info = await imageInfo(page, await downloaded(file));
    expect(info).toMatchObject({ type: 'jpeg', width: 827, height: 1063 });
    expect(near(info.corner, [255, 255, 255])).toBe(true);
  });
});
