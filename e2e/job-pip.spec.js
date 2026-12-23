import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures.js';

const media = (name) => fileURLToPath(new URL(`./support/media/${name}`, import.meta.url));

/** Stands in for Document Picture-in-Picture with a same-origin frame the test can read. */
async function fakePip(page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'documentPictureInPicture', {
      configurable: true,
      value: {
      requestWindow: async () => {
        const frame = document.createElement('iframe');
        frame.id = 'fake-pip';
        document.body.append(frame);
        const win = frame.contentWindow;
        window.__pipLog = [];
        new win.MutationObserver(() => window.__pipLog.push(win.document.body.innerText)).observe(win.document.body, {
          childList: true,
          subtree: true,
          characterData: true,
        });
        win.close = () => frame.remove();
        return win;
        },
      },
    });
  });
}

/** Records Wake Lock calls in window.__log. */
async function fakeWakeLock(page) {
  await page.addInitScript(() => {
    window.__log = [];
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: async () => (window.__log.push('lock'), { release: async () => window.__log.push('release') }) },
    });
  });
}

const shownOnTop = (page) => page.evaluate(() => window.__pipLog.join('\n'));

test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

test.describe('Progress on top', () => {
  test('shows a running conversion in the always-on-top window and closes it when done', async ({ page }) => {
    // Given a video being re-encoded to WebM on a browser with Picture-in-Picture
    await fakePip(page);
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('h264.mp4'));
    await page.getByLabel('Format', { exact: true }).selectOption('webm');
    await page.getByRole('button', { name: 'Convert', exact: true }).click();

    // When its progress is kept on top
    await page.getByRole('button', { name: 'Keep on top' }).click();

    // Then the window shows the progress and closes once the video is ready
    await expect(page.getByRole('button', { name: 'Download video' })).toBeVisible({ timeout: 60_000 });
    const shown = await page.evaluate(() => window.__pipLog.join('\n'));
    expect(shown).toMatch(/Conversion progress: \d+%/);
    await expect(page.locator('#fake-pip')).toHaveCount(0);
  });

  test('offers no button where Picture-in-Picture is missing', async ({ page }) => {
    // Given a video being re-encoded on a browser without Document Picture-in-Picture
    await page.addInitScript(() => {
      Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: undefined });
    });
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('h264.mp4'));
    await page.getByLabel('Format', { exact: true }).selectOption('webm');

    // When the conversion runs
    await page.getByRole('button', { name: 'Convert', exact: true }).click();

    // Then no Keep on top button is shown while it works
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keep on top' })).toHaveCount(0);
  });

  test('keeps the screen awake while converting and badges the app if the job ends in the background', async ({ page }) => {
    // Given a browser with Wake Lock and Badging, whose page can be sent to the background
    await page.addInitScript(() => {
      window.__log = [];
      window.__hidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: { request: async () => (window.__log.push('lock'), { release: async () => window.__log.push('release') }) },
      });
      navigator.setAppBadge = async () => window.__log.push('badge');
      navigator.clearAppBadge = async () => window.__log.push('clear');
    });
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('h264.mp4'));
    await page.getByLabel('Format', { exact: true }).selectOption('webm');

    // When the conversion runs while the reader is in another tab, and they come back after it ends
    await page.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__log)).toContain('lock');
    await page.evaluate(() => {
      window.__hidden = true;
    });
    await expect(page.getByRole('button', { name: 'Download video' })).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => {
      window.__hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Then the screen lock was taken and released, the icon was badged at the end and cleared on return
    expect(await page.evaluate(() => window.__log)).toEqual(['lock', 'release', 'badge', 'clear']);
  });

  test('shows a video background removal in the always-on-top window', async ({ page }) => {
    // Given a video whose background colour is being removed
    await fakePip(page);
    await page.goto('/video-background-remover');
    await page.locator('input[type="file"]').first().setInputFiles(media('hd.mp4'));
    await page.getByText('Background colour', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Remove background (WebM)' }).click();

    // When its progress is kept on top
    await page.getByRole('button', { name: 'Keep on top' }).click();

    // Then the window shows the progress and closes once the video is ready
    await expect(page.getByRole('button', { name: /^Download WEBM/ })).toBeVisible({ timeout: 60_000 });
    expect(await shownOnTop(page)).toMatch(/\d+%/);
    await expect(page.locator('#fake-pip')).toHaveCount(0);
  });

  test('shows a video watermark removal in the always-on-top window', async ({ page }) => {
    // Given a video with a marked watermark being removed
    await fakePip(page);
    await page.goto('/video-watermark-remover');
    await page.locator('input[type="file"]').first().setInputFiles(media('hd.mp4'));
    const stage = page.getByTestId('vwr-paint');
    await expect(stage).toBeVisible();
    await stage.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = await stage.boundingBox();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Remove watermark (MP4)' }).click();

    // When its progress is kept on top
    await page.getByRole('button', { name: 'Keep on top' }).click();

    // Then the window shows the progress and closes once the video is ready
    await expect(page.getByRole('button', { name: /^Download MP4/ })).toBeVisible({ timeout: 60_000 });
    expect(await shownOnTop(page)).toMatch(/\d+%/);
    await expect(page.locator('#fake-pip')).toHaveCount(0);
  });

  test('keeps one always-on-top window for a whole batch of images being read', async ({ page }) => {
    // Given two images being read
    await fakePip(page);
    await page.goto('/ocr');
    await page.locator('input[type="file"]').first().setInputFiles([media('portrait.jpg'), media('../../../public/icon-512.png')]);

    // When their progress is kept on top
    await page.getByRole('button', { name: 'Keep on top' }).click();

    // Then the window goes past the first image and closes once both are read
    await expect(page.getByRole('button', { name: 'Keep on top' })).toHaveCount(0, { timeout: 60_000 });
    const percents = [...(await shownOnTop(page)).matchAll(/Reading text\.\.\. (\d+)%/g)].map((match) => Number(match[1]));
    expect(Math.max(...percents)).toBeGreaterThanOrEqual(50);
    await expect(page.locator('#fake-pip')).toHaveCount(0);
  });

  test('shows a behaviour analysis in the always-on-top window', async ({ page }) => {
    // Given a video being analysed
    await fakePip(page);
    await page.goto('/behaviour-analysis');
    await page.locator('input[type="file"]').first().setInputFiles(media('h264.mp4'));

    // When its progress is kept on top
    await page.getByRole('button', { name: 'Keep on top' }).click();

    // Then the window shows the progress and closes at the end
    await expect(page.getByRole('button', { name: 'Keep on top' })).toHaveCount(0, { timeout: 60_000 });
    expect(await shownOnTop(page)).toMatch(/\S/);
    await expect(page.locator('#fake-pip')).toHaveCount(0);
  });

  test('keeps the screen awake in a tool without the always-on-top window', async ({ page }) => {
    // Given a video ready to become a GIF
    await fakeWakeLock(page);
    await page.goto('/video-to-gif');
    await page.locator('input[type="file"]').first().setInputFiles(media('h264.mp4'));
    const create = page.getByRole('button', { name: 'Create GIF', exact: true });
    await expect(create).toBeEnabled();
    expect(await page.evaluate(() => window.__log)).toEqual([]);

    // When the GIF is made
    await create.click();

    // Then the screen lock is taken for the job and released at the end
    await expect.poll(() => page.evaluate(() => window.__log), { timeout: 60_000 }).toEqual(['lock', 'release']);
  });

  test('keeps the screen awake while the voice is recorded', async ({ page }) => {
    // Given the voice recorder
    await fakeWakeLock(page);
    await page.goto('/voice-recorder');

    // When a recording is started
    await page.getByRole('button', { name: 'Start recording', exact: true }).click();

    // Then the screen lock is held until the recording is stopped
    await expect.poll(() => page.evaluate(() => window.__log)).toEqual(['lock']);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__log)).toEqual(['lock', 'release']);
  });
});
