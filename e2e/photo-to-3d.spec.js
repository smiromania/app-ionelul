import { pngFile } from './support/files.js';
import { downloaded, imageInfo } from './support/images.js';
import { fakeWorkers } from './support/workers.js';
import { expect, test } from './fixtures.js';

/** A "depth model" that sees a near disc in the middle of every photo. */
const FAKE_DEPTH = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'depth') return;
  const { width, height } = data.image;
  const depth = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (Math.hypot(x / width - 0.5, y / height - 0.5) < 0.25) depth[y * width + x] = 255;
  self.postMessage({ type: 'result', id: data.id, width, height, depth });
});
`;
const photo = pngFile(240, 180, [200, 60, 40], 'photo.png', [40, 90, 200]);

async function open(page) {
  await fakeWorkers(page, { depth: FAKE_DEPTH });
  await page.goto('/photo-to-3d');
  await page.locator('input[type="file"]').setInputFiles(photo);
  await expect(page.getByLabel('3D preview')).toBeVisible();
  await page.getByLabel('Length').fill('2');
}
async function saved(page, name) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  const file = await download;
  return { name: file.suggestedFilename(), buffer: await downloaded(file) };
}
const picture = (page) => page.getByLabel('3D preview').evaluate((canvas) => canvas.toDataURL());

test.describe('Photo to 3D', () => {
  test('moves the photo, and stops when paused', async ({ page }) => {
    // Given a photo with depth
    await open(page);

    // When the preview plays
    const first = await picture(page);

    // Then the picture changes until it is paused
    await expect.poll(() => picture(page)).not.toBe(first);
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.waitForTimeout(200);
    const paused = await picture(page);
    await page.waitForTimeout(200);
    expect(await picture(page)).toBe(paused);
  });

  test('saves a video of the chosen length', async ({ page }) => {
    // Given a small photo with depth
    await open(page);

    // When the video is saved
    const video = await saved(page, 'Video (MP4)');

    // Then it is an MP4 of two seconds
    expect(video.name).toBe('photo-3d.mp4');
    const info = await page.evaluate(async (bytes) => {
      const el = document.createElement('video');
      el.src = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: 'video/mp4' }));
      await new Promise((resolve, reject) => ((el.onloadedmetadata = resolve), (el.onerror = reject)));
      return { duration: el.duration, long: Math.max(el.videoWidth, el.videoHeight) };
    }, [...video.buffer]);
    expect(info.duration).toBeCloseTo(2, 1);
    expect(info.long).toBe(240);
  });

  test('saves an animated GIF', async ({ page }) => {
    // Given a photo with depth
    await open(page);

    // When the GIF is saved
    const gif = await saved(page, 'GIF');

    // Then it is a looping GIF
    expect(gif.name).toBe('photo-3d.gif');
    expect(gif.buffer.subarray(0, 6).toString()).toBe('GIF89a');
    expect(gif.buffer.includes('NETSCAPE2.0')).toBe(true);
  });

  test('saves the 3D glasses picture, the pair and the depth map', async ({ page }) => {
    // Given a photo with depth
    await open(page);

    // When the pictures are saved
    const glasses = await imageInfo(page, (await saved(page, 'For red-cyan glasses')).buffer);
    const pair = await imageInfo(page, (await saved(page, 'Side by side (VR)')).buffer);
    const depth = await saved(page, 'Depth map');

    // Then the pair is twice as wide as the single picture
    expect(pair).toMatchObject({ width: glasses.width * 2, height: glasses.height });
    expect(depth.name).toBe('photo-depth.png');
  });
});
