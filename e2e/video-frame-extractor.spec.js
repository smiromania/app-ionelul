import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { downloaded, imageInfo, near } from './support/images.js';
import { expect, test } from './fixtures.js';

/** 6 s at 320 × 240: a test pattern, then solid red, then a Mandelbrot set, 2 s each. */
const SCENES = fileURLToPath(new URL('./support/media/scenes.mp4', import.meta.url));

test.describe('Video frame extractor', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/video-frame-extractor');
    await page.locator('input[type="file"]').first().setInputFiles(SCENES);
    await expect(page.getByRole('button', { name: 'Extract frames' })).toBeVisible();
  });

  test('keeps one frame per scene', async ({ page }) => {
    // When the frames are taken at scene changes
    await page.getByText('Scene changes', { exact: true }).click();
    await page.getByRole('button', { name: 'Extract frames' }).click();

    // Then there is one frame at the start of each of the three shots
    await expect(page.locator('.vf-frame span')).toHaveText(['0:00.0', '0:02.0', '0:04.0']);

    // And the middle one is the red shot
    const download = page.waitForEvent('download');
    await page.locator('.vf-frame').nth(1).click();
    const file = await download;
    const info = await imageInfo(page, await downloaded(file));
    expect(file.suggestedFilename()).toBe('scenes-00m02s000.jpg');
    expect(info.type).toBe('jpeg');
    expect(near(info.center, [255, 0, 0], 40)).toBe(true);
  });

  test('downloads a set number of PNG frames as a ZIP', async ({ page }) => {
    // Given four frames, PNG, at the original size
    await page.getByText('A set number', { exact: true }).click();
    await page.getByLabel('Number of frames').fill('4');
    await page.getByLabel('Format').selectOption('png');
    await expect(page.getByText('Frames: 4 ·')).toBeVisible();

    // When they are extracted and downloaded together
    await page.getByRole('button', { name: 'Extract frames' }).click();
    await expect(page.locator('.vf-frame')).toHaveCount(4);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download all (ZIP)' }).click();
    const zip = unzipSync(new Uint8Array(await downloaded(await download)));

    // Then the ZIP holds four full-size PNGs named by their time, spread over the clip
    const names = Object.keys(zip).sort();
    expect(names).toEqual(['scenes-00m00s750.png', 'scenes-00m02s250.png', 'scenes-00m03s750.png', 'scenes-00m05s250.png']);
    const first = await imageInfo(page, Buffer.from(zip[names[0]]));
    expect([first.type, first.width, first.height]).toEqual(['png', 320, 240]);
  });
});
