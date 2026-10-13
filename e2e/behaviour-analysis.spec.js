import { expect, test } from './fixtures.js';

async function facelessWebm(page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = '#204060';
      ctx.fillRect(0, 0, 320, 240);
      ctx.fillStyle = '#e0c040';
      ctx.fillRect(20 + i * 5, 90, 60, 60);
      await new Promise((resolve) => setTimeout(resolve, 33));
    }
    recorder.stop();
    await stopped;
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  });
  return { name: 'no-face.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) };
}

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

test.describe('Behaviour analysis demo', () => {
  test('warns that it is a research prototype and offers video and camera input', async ({ page }) => {
    // Given the demo page
    await page.goto('/behaviour-analysis');

    // Then the disclaimer and both input modes are shown, video first
    await expect(page.getByText('Research prototype, not a medical device.')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Video file' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Live camera' })).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByText('Drop a video of a face here')).toBeVisible();
  });

  test('reports a video without a face instead of a verdict', async ({ page }) => {
    // Given a video in which no face ever appears
    await page.goto('/behaviour-analysis');
    const video = await facelessWebm(page);

    // When it is analysed
    await page.locator('input[type="file"]').first().setInputFiles(video);

    // Then no verdict is given and the missing face is explained
    await expect(page.getByRole('alert')).toHaveText(/No face was found long enough to score/, { timeout: 60_000 });
    await expect(page.getByText('Atypical behaviour', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download scores (CSV)' })).toHaveCount(0);
  });

  test('goes back to the file picker for another video', async ({ page }) => {
    // Given an analysed video
    await page.goto('/behaviour-analysis');
    await page.locator('input[type="file"]').first().setInputFiles(await facelessWebm(page));
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 60_000 });

    // When another video is asked for
    await page.getByRole('button', { name: 'Analyse another video' }).click();

    // Then the drop zone is back and the error is gone
    await expect(page.getByText('Drop a video of a face here')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('shows the Romanian page', async ({ page }) => {
    // Given the Romanian version of the demo
    await page.goto('/ro/behaviour-analysis');

    // Then the title and modes are translated
    await expect(page.getByRole('heading', { level: 1, name: 'Demo analiză comportamentală' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Cameră live' })).toBeVisible();
  });

  test.describe('live camera', () => {
    test('runs live on the camera and says when no face is seen', async ({ page }) => {
      // Given the live camera mode (a fake camera without a face)
      await page.goto('/behaviour-analysis');
      await page.getByRole('tab', { name: 'Live camera' }).click();

      // When the camera is started
      await page.getByRole('button', { name: 'Start camera' }).click();

      // Then frames are analysed and the missing face is reported
      await expect(page.getByTestId('ba-live-status')).toHaveText('No face', { timeout: 60_000 });
      await expect(page.getByText('Frames / s')).toBeVisible();
    });

    test('shows which device runs the models', async ({ page }) => {
      // Given the live camera mode
      await page.goto('/behaviour-analysis');
      await page.getByRole('tab', { name: 'Live camera' }).click();

      // When the camera is started
      await page.getByRole('button', { name: 'Start camera' }).click();

      // Then the page says where face detection and the network run
      await expect(page.getByTestId('ba-engine')).toHaveText(/^Runs on: face detection CPU, network (CPU|GPU)$/, { timeout: 60_000 });
    });

    test('stops the camera', async ({ page }) => {
      // Given a running live analysis
      await page.goto('/behaviour-analysis');
      await page.getByRole('tab', { name: 'Live camera' }).click();
      await page.getByRole('button', { name: 'Start camera' }).click();
      await expect(page.getByTestId('ba-live-status')).toHaveText('No face', { timeout: 60_000 });

      // When the camera is stopped
      await page.getByRole('button', { name: 'Stop camera' }).click();

      // Then the camera is released and can be started again
      await expect(page.getByRole('button', { name: 'Start camera' })).toBeVisible();
      await expect(page.getByTestId('ba-live-status')).toHaveCount(0);
      expect(await page.locator('.ba-camera video').evaluate((video) => video.srcObject)).toBeNull();
    });
  });
});
