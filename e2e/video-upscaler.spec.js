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

  test('previews one frame side by side with the time the clip will take', async ({ page }) => {
    // Given a one-second clip of 10 frames
    await page.goto('/video-upscaler');
    await page.locator('input[type="file"]').setInputFiles(media('tiny.mp4'));
    await expect(page.getByText('0:01.0, 10 frames')).toBeVisible();

    // When one frame is previewed at 4x
    await page.getByLabel('Size', { exact: true }).selectOption('4');
    await page.getByRole('button', { name: 'Preview this frame' }).click();

    // Then the original and upscaled frames are shown with an estimate for the 10 frames
    await expect(page.getByRole('slider', { name: 'Compare original and upscaled' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/s per frame: the selected part takes about \d+ (s|min)\./)).toBeVisible();
    await expect(page.getByText('Upscaled', { exact: true })).toBeVisible();
  });

  test('offers only 2x for a 720p video, so the result stays within 4K', async ({ page }) => {
    // Given a 1280 x 720 video
    await page.goto('/video-upscaler');
    await page.locator('input[type="file"]').setInputFiles(media('hd.mp4'));

    // When the sizes are listed
    const size = page.getByLabel('Size', { exact: true });

    // Then 2x gives 2560 x 1440 and 4x is not available
    await expect(size).toHaveValue('2');
    await expect(size.locator('option[value="2"]')).toHaveText('2× (2560 × 1440)');
    await expect(size.locator('option[value="4"]')).toBeDisabled();
    await expect(size.locator('option[value="4"]')).toHaveText('4× – over 4K');
  });

  test('upscales an OpenCV MPEG-4 video after converting it to H.264', async ({ page }) => {
    // Given a 64 x 48 MP4 with MPEG-4 Part 2 ("mp4v") video, as OpenCV writes it
    await page.goto('/video-upscaler');
    await page.locator('input[type="file"]').setInputFiles(media('opencv.mp4'));
    await expect(page.getByText('so it was first converted to H.264')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('0:01.0, 10 frames')).toBeVisible();

    // When it is upscaled 2x
    await page.getByLabel('Model', { exact: true }).selectOption('anime');
    await page.getByRole('button', { name: 'Upscale video' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download video' }).click({ timeout: 120_000 });
    const file = await download;
    const mp4 = await downloaded(file);

    // Then the result is a 128 x 96 MP4 named after the original
    expect(file.suggestedFilename()).toBe('opencv-2x.mp4');
    expect(mp4.subarray(4, 8).toString('latin1')).toBe('ftyp');
    await expect(page.getByText('128 × 96 px')).toBeVisible();
  });
});
