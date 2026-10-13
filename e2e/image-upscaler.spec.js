import { pngFile } from './support/files.js';
import { downloaded, imageInfo, near } from './support/images.js';
import { expect, test } from './fixtures.js';

/** Stands in for the AI worker, whose model the offline runs cannot download: it repeats each pixel. */
const FAKE_WORKER = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'upscale') return;
  const k = data.model === 'x2' ? 2 : 4;
  const width = data.width * k;
  const height = data.height * k;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (Math.floor(y / k) * data.width + Math.floor(x / k)) * 3;
      const o = (y * width + x) * 4;
      rgba.set([data.rgb[s], data.rgb[s + 1], data.rgb[s + 2], 255], o);
    }
  }
  self.postMessage({ type: 'progress', id: data.id, done: 0, total: 1 });
  self.postMessage({ type: 'progress', id: data.id, done: 1, total: 1 });
  self.postMessage({ type: 'result', id: data.id, width, height, rgba }, [rgba.buffer]);
});
`;

/** Stands in for the face restoration worker: it would only be asked about faces, and there are none. */
const FAKE_RESTORE = `
self.addEventListener('message', ({ data }) => self.postMessage({ type: 'result', id: data.id, rgba: data.rgba }, [data.rgba.buffer]));
`;

test.describe('AI image upscaler', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (/\.type!==`upscale`/.test(body)) await route.fulfill({ response, body: FAKE_WORKER });
      else if (/`colorize`/.test(body)) await route.fulfill({ response, body: FAKE_RESTORE });
      else await route.fulfill({ response, body });
    });
  });

  test('sharpens the upscaled image', async ({ page }) => {
    // Given a photo with a dark left half and a light right half, upscaled 2x
    await page.goto('/image-upscaler');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(40, 30, [60, 60, 60], 'margine.png', [180, 180, 180]));
    await page.getByRole('button', { name: 'Upscale', exact: true }).click();
    const save = page.getByRole('button', { name: 'Download (80 × 60)' });
    await expect(save).toBeVisible();

    // When the sharpness is turned up and the PNG is downloaded
    await page.getByLabel('Sharpness').fill('100');
    const download = page.waitForEvent('download');
    await save.click();
    const file = await download;
    const info = await imageInfo(page, await downloaded(file));

    // Then the light side of the edge is brighter, while flat areas stay as they were
    expect(file.suggestedFilename()).toBe('margine-2x.png');
    expect(info.center[0]).toBeGreaterThan(200);
    expect(near(info.corner, [60, 60, 60, 255], 2)).toBe(true);
  });

  test('looks for faces to restore after upscaling', async ({ page }) => {
    // Given a picture without faces, upscaled with face restoration on
    await page.goto('/image-upscaler');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(40, 30, [60, 60, 60], 'logo.png', [180, 180, 180]));
    await page.getByLabel('Also restore faces (GFPGAN)').check();
    await page.getByRole('button', { name: 'Upscale', exact: true }).click();

    // Then it is enlarged, and says that no face needed restoring
    await expect(page.getByRole('button', { name: 'Download (80 × 60)' })).toBeVisible();
    await expect(page.getByText('No faces were found, so only the upscaling was applied.')).toBeVisible();
  });
});
