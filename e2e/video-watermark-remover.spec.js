import { fileURLToPath } from 'node:url';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

/** 2 s at 320 × 240, 15 fps: a scrolling test pattern under a static white logo with a black bar (x 236-304, y 14-44), with a tone. */
const WATERMARKED = fileURLToPath(new URL('./support/media/watermark.mp4', import.meta.url));
const LOGO = { x: 236, y: 14, w: 68, h: 30 };
/** 2 s at 320 × 240, 15 fps: the same logo moving right from (20, 14) for 1 s, then jumping to (200, 190). */
const MOVING = fileURLToPath(new URL('./support/media/moving-watermark.mp4', import.meta.url));

/** Drags a box over the stage, in video pixels. */
async function drawBox(page, { x, y, w, h }) {
  const stage = page.getByTestId('vwr-paint');
  // Centred, so neither the navbar nor the footer bar covers the corners.
  await stage.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const box = await stage.boundingBox();
  const at = (px, py) => [box.x + (px / 320) * box.width, box.y + (py / 240) * box.height];
  await page.mouse.move(...at(x, y));
  await page.mouse.down();
  await page.mouse.move(...at(x + w, y + h), { steps: 5 });
  await page.mouse.up();
}

/** Share of the logo's area that is still pure white or pure black in `selector`'s picture (a video at `at` s, or a canvas). */
const logoShare = (page, selector, logo = LOGO, at = 0.5) =>
  page.evaluate(
    async ({ selector, logo, at }) => {
      const source = document.querySelector(selector);
      if (source instanceof HTMLVideoElement) {
        if (source.readyState < 1) await new Promise((resolve) => (source.onloadedmetadata = resolve));
        // A seek makes Chrome decode and paint the frame even while paused off screen.
        if (source.currentTime !== at || source.seeking)
          await new Promise((resolve) => {
            source.onseeked = resolve;
            source.currentTime = at;
          });
      }
      const width = source.videoWidth ?? source.width;
      const height = source.videoHeight ?? source.height;
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(source, 0, 0, width, height);
      const { data } = ctx.getImageData(logo.x + 4, logo.y + 4, logo.w - 8, logo.h - 8);
      let flat = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if ((r > 235 && g > 235 && b > 235) || (r < 25 && g < 25 && b < 25)) flat++;
      }
      return { width, height, share: flat / (data.length / 4), duration: source.duration };
    },
    { selector, logo, at },
  );

test.describe('Video watermark remover', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/video-watermark-remover');
    await page.locator('input[type="file"]').first().setInputFiles(WATERMARKED);
    await expect(page.getByTestId('vwr-paint')).toBeVisible();
  });

  test('removes a boxed logo from every frame and keeps size and sound', async ({ page }) => {
    // Given the logo marked with a box
    const run = page.getByRole('button', { name: 'Remove watermark (MP4)' });
    await expect(run).toBeDisabled();
    await drawBox(page, LOGO);

    // When the video is exported with the smooth fill
    await run.click();
    const save = page.getByRole('button', { name: /^Download MP4/ });
    await expect(save).toBeVisible({ timeout: 60_000 });

    // Then the logo is gone from the result and the size is kept
    // (Chrome paints a paused video's first frame only once it is on screen.)
    await page.locator('.vbg-result video').scrollIntoViewIfNeeded();
    await expect.poll(async () => (await logoShare(page, '.vbg-result video')).share).toBeLessThan(0.05);
    const frame = await logoShare(page, '.vbg-result video');
    expect([frame.width, frame.height]).toEqual([320, 240]);

    // And the download is an MP4 with the sound kept
    const download = page.waitForEvent('download');
    await save.click();
    const file = await download;
    const mp4 = await downloaded(file);
    expect(file.suggestedFilename()).toBe('watermark-clean.mp4');
    expect(mp4.subarray(4, 8).toString()).toBe('ftyp');
    expect(mp4.includes('mp4a')).toBe(true);
  });

  test('finds the static logo on its own', async ({ page }) => {
    // When automatic detection runs
    await page.getByRole('button', { name: 'Find the watermark automatically' }).click();

    // Then it reports the logo found and marks it, and nothing far from it
    await expect(page.getByText('Found and marked.', { exact: false })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Remove watermark (MP4)' })).toBeEnabled();
    const marks = await page.locator('.wmr-stage__marks').evaluate((canvas) => {
      const ctx = canvas.getContext('2d');
      const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
      return { logo: alpha(270, 29), corner: alpha(20, 220), middle: alpha(160, 120) };
    });
    expect(marks.logo).toBeGreaterThan(0);
    expect(marks.corner).toBe(0);
    expect(marks.middle).toBe(0);
  });

  test('undo and clear leave nothing to remove', async ({ page }) => {
    // Given a box drawn over the logo
    const run = page.getByRole('button', { name: 'Remove watermark (MP4)' });
    await drawBox(page, LOGO);
    await expect(run).toBeEnabled();

    // When the mark is undone
    await page.getByRole('button', { name: 'Undo mark' }).click();

    // Then there is nothing to remove
    await expect(run).toBeDisabled();

    // When a box is drawn again and the marks are cleared
    await drawBox(page, LOGO);
    await expect(run).toBeEnabled();
    await page.getByRole('button', { name: 'Clear marks' }).click();

    // Then there is nothing to remove again
    await expect(run).toBeDisabled();
  });

  test('before / after shows the cleaned frame', async ({ page }) => {
    // Given the logo marked with a box
    await drawBox(page, LOGO);

    // When the before / after view is opened
    await page.getByText('Before / after', { exact: true }).click();

    // Then the result side shows the frame without the logo
    await expect(page.getByLabel('Result', { exact: true })).toBeVisible();
    await expect.poll(async () => (await logoShare(page, '.bgr-stage__result')).share, { timeout: 15_000 }).toBeLessThan(0.05);
    expect((await logoShare(page, '.bgr-stage__original')).share).toBeGreaterThan(0.9);
  });

  test('exports only the chosen stretch', async ({ page }) => {
    // Given the logo marked and the export cut to the first second
    await drawBox(page, LOGO);
    await page.getByLabel('To', { exact: true }).fill('1');
    await expect(page.getByText('0:01.0 · about 15 frames · 320 × 240 px')).toBeVisible();

    // When it is exported
    await page.getByRole('button', { name: 'Remove watermark (MP4)' }).click();
    await expect(page.getByRole('button', { name: /^Download MP4/ })).toBeVisible({ timeout: 60_000 });

    // Then the result lasts about a second
    await page.locator('.vbg-result video').scrollIntoViewIfNeeded();
    const frame = await logoShare(page, '.vbg-result video');
    expect(frame.duration).toBeGreaterThan(0.8);
    expect(frame.duration).toBeLessThan(1.2);
  });
});

test.describe('Video watermark remover with a moving watermark', () => {
  const EARLY = { x: 40, y: 14, w: 68, h: 30 };
  const LATE = { x: 200, y: 190, w: 68, h: 30 };

  test.beforeEach(async ({ page }) => {
    await page.goto('/video-watermark-remover');
    await page.locator('input[type="file"]').first().setInputFiles(MOVING);
    await expect(page.getByTestId('vwr-paint')).toBeVisible();
  });

  /** Exports and waits for the result. */
  async function exportClean(page) {
    await page.getByRole('button', { name: 'Remove watermark (MP4)' }).click();
    await expect(page.getByRole('button', { name: /^Download MP4/ })).toBeVisible({ timeout: 60_000 });
    await page.locator('.vbg-result video').scrollIntoViewIfNeeded();
  }

  test('follows a logo that moves and then jumps to another corner', async ({ page }) => {
    // Given the logo marked on the first frame
    await drawBox(page, { x: 16, y: 10, w: 76, h: 38 });

    // When it is followed through the video
    await page.getByRole('button', { name: 'Follow the watermark' }).click();

    // Then it is found in nearly every frame
    const status = page.getByText(/^Followed: found in \d+ of \d+ frames/);
    await expect(status).toBeVisible({ timeout: 30_000 });
    const [, found, total] = (await status.textContent()).match(/found in (\d+) of (\d+)/).map(Number);
    expect(found / total).toBeGreaterThan(0.9);

    // And the export cleans it while it moves and after the jump
    await exportClean(page);
    await expect.poll(async () => (await logoShare(page, '.vbg-result video', EARLY, 0.5)).share).toBeLessThan(0.05);
    expect((await logoShare(page, '.vbg-result video', LATE, 1.5)).share).toBeLessThan(0.05);
  });

  test('shows the split button and its guide under the timeline', async ({ page }) => {
    // Given the frame shown at the start, where nothing can be split
    const split = page.getByRole('button', { name: /^New area from/ });
    await expect(split).toBeDisabled();
    await expect(page.getByText('How to clean a watermark that changes place')).toBeVisible();
    await expect(page.locator('.vwr-guide li')).toHaveCount(4);

    // When the frame shown moves into the video
    await page.getByLabel('Frame shown', { exact: true }).fill('0.8');

    // Then the button names that moment and can split there
    await expect(page.getByRole('button', { name: 'New area from 0:00.8' })).toBeEnabled();
  });

  test('cleans a different area on each part of the timeline', async ({ page }) => {
    // Given the path of the moving logo marked for the first part
    await drawBox(page, { x: 16, y: 10, w: 116, h: 38 });

    // When the timeline is split where the logo jumps and the second part marked at its new place
    await page.getByLabel('Frame shown', { exact: true }).fill('1.2');
    await page.getByRole('button', { name: 'New area from 0:01.2' }).click();
    await expect(page.getByRole('button', { name: 'Part 2: 0:01.2 to 0:02.0' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Clear marks' }).click();
    await drawBox(page, { x: 196, y: 186, w: 76, h: 38 });

    // Then each part keeps its own marks
    await page.getByRole('button', { name: 'Part 1: 0:00.0 to 0:01.2' }).click();
    const marks = () => page.locator('.wmr-stage__marks').evaluate((canvas) => {
      const ctx = canvas.getContext('2d');
      return [ctx.getImageData(50, 29, 1, 1).data[3], ctx.getImageData(234, 205, 1, 1).data[3]];
    });
    await expect.poll(marks).toEqual([expect.any(Number), 0]);
    expect((await marks())[0]).toBeGreaterThan(0);

    // And the export cleans the logo in both parts
    await exportClean(page);
    await expect.poll(async () => (await logoShare(page, '.vbg-result video', EARLY, 0.5)).share).toBeLessThan(0.05);
    expect((await logoShare(page, '.vbg-result video', LATE, 1.5)).share).toBeLessThan(0.05);
  });
});
