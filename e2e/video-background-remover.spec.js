import { fileURLToPath } from 'node:url';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

/** 2 s at 320 × 240: a 120 px test pattern sliding over a green screen, with a tone. */
const GREEN = fileURLToPath(new URL('./support/media/green.mp4', import.meta.url));

/** Size, corner and centre pixels (RGBA) of the first frame of the result video. */
const firstFrame = (page) =>
  page.evaluate(async () => {
    const video = document.querySelector('.vbg-result video');
    if (video.readyState < 2) await new Promise((resolve) => (video.onloadeddata = resolve));
    const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
    // Share of pure-red pixels where the test pattern sits in the first frame (x 60-180, y 60-180).
    const box = ctx.getImageData(70, 70, 100, 100).data;
    let red = 0;
    for (let i = 0; i < box.length; i += 4) if (box[i] > 200 && box[i + 1] < 60 && box[i + 2] < 60) red++;
    return { width: video.videoWidth, height: video.videoHeight, corner: pixel(5, 5), center: pixel(160, 120), redShare: red / (box.length / 4) };
  });

test.describe('Video background remover', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/video-background-remover');
    await page.locator('input[type="file"]').first().setInputFiles(GREEN);
    await expect(page.getByTestId('vbg-preview')).toBeVisible();
  });

  test('keys out a green screen into a transparent WebM', async ({ page }) => {
    // When the background colour method is picked
    await page.getByText('Background colour', { exact: true }).first().click();

    // Then the green is found on its own
    await expect(page.getByLabel('Background colour', { exact: true })).toHaveValue(/^#0[0-9a-f]b[0-9a-f]{3}$/i);

    // And the export is a WebM whose background is transparent and subject opaque
    await page.getByRole('button', { name: 'Remove background (WebM)' }).click();
    const save = page.getByRole('button', { name: /^Download WEBM/ });
    await expect(save).toBeVisible({ timeout: 60_000 });
    // (Chrome paints a paused video's first frame only once it is on screen.)
    await page.locator('.vbg-result video').scrollIntoViewIfNeeded();
    await expect.poll(async () => (await firstFrame(page)).center[3]).toBeGreaterThan(245);
    const frame = await firstFrame(page);
    expect([frame.width, frame.height]).toEqual([320, 240]);
    expect(frame.corner[3]).toBeLessThan(10);

    const download = page.waitForEvent('download');
    await save.click();
    const file = await download;
    const webm = await downloaded(file);
    expect(file.suggestedFilename()).toBe('green-transparent.webm');
    // EBML header, and the sound kept (as Opus).
    expect([...webm.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect(webm.includes('A_OPUS')).toBe(true);
  });

  test('puts the subject on a new colour as MP4', async ({ page }) => {
    // Given the colour key and a red background
    await page.getByText('Background colour', { exact: true }).first().click();
    await page.getByText('Colour', { exact: true }).click();
    await page.locator('#vbg-bg').fill('#ff0000');
    await page.locator('#vbg-bg').press('Enter');

    // When it is exported
    await page.getByRole('button', { name: 'Remove background (MP4)' }).click();
    await expect(page.getByRole('button', { name: /^Download MP4/ })).toBeVisible({ timeout: 60_000 });

    // Then the green is now red and the subject is still there
    await page.locator('.vbg-result video').scrollIntoViewIfNeeded();
    await expect.poll(async () => (await firstFrame(page)).corner[0]).toBeGreaterThan(200);
    const frame = await firstFrame(page);
    expect(frame.corner[1]).toBeLessThan(60);
    expect(frame.redShare).toBeLessThan(0.5);
  });
});
