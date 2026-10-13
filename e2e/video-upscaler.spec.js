import { fileURLToPath } from 'node:url';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const media = (name) => fileURLToPath(new URL(`./support/media/${name}`, import.meta.url));

test.describe('Video upscaler', () => {
  test('upscales a short clip 2x with the animation model, keeping the sound', async ({ page }) => {
    // Given a one-second 64 x 48 clip with sound
    await page.goto('/video-upscaler');
    await page.locator('input[type="file"]').setInputFiles(media('tiny.mp4'));
    await expect(page.getByText('0:01.0 · 10 fps', { exact: false })).toBeVisible();

    // When it is upscaled 2x with the animation model
    await page.getByLabel('Model', { exact: true }).selectOption('anime');
    await expect(page.getByLabel('Size', { exact: true })).toHaveValue('2');
    await page.getByRole('button', { name: 'Upscale video' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download video' }).click({ timeout: 120_000 });
    const file = await download;
    const mp4 = await downloaded(file);

    // Then the MP4 is 128 x 96 and still has its AAC sound
    expect(file.suggestedFilename()).toBe('tiny-2x.mp4');
    expect(mp4.subarray(4, 8).toString('latin1')).toBe('ftyp');
    await expect(page.getByText('128 × 96 px')).toBeVisible();
    expect(mp4.includes('mp4a')).toBe(true);
  });

});
