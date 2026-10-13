import { expect, test } from './fixtures.js';

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

test.describe('ADHD demo', () => {
  test('warns that it is a research prototype and offers video and camera input', async ({ page }) => {
    // Given the demo page
    await page.goto('/adhd-demo');

    // Then the disclaimer and both input modes are shown, video first
    await expect(page.getByText('Research prototype, not a medical device.')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Video file' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'Live camera' })).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByText('Drop a video of a face here')).toBeVisible();
  });
});
