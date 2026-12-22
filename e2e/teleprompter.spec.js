import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.js';

const SCRIPT = Array.from({ length: 60 }, (_, i) => `Sentence number ${i + 1} of the speech.`).join('\n');
const scrolled = (page) => page.getByTestId('prompter').evaluate((el) => el.scrollTop);

test.use({ permissions: ['camera', 'microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

test.describe('Teleprompter', () => {
  test('scrolls the script after the countdown and stops on demand', async ({ page }) => {
    // Given a script and a one second countdown
    await page.goto('/teleprompter');
    await page.getByLabel('Script', { exact: true }).fill(SCRIPT);
    await page.getByLabel('Countdown').fill('1');

    // When the text is started
    await page.getByRole('button', { name: 'Start scrolling' }).click();
    await expect(page.locator('.tp-count')).toHaveText('1');

    // Then it scrolls until it is stopped
    await expect.poll(() => scrolled(page)).toBeGreaterThan(20);
    await page.getByRole('button', { name: 'Stop scrolling' }).click();
    const at = await scrolled(page);
    await page.waitForTimeout(300);
    expect(await scrolled(page)).toBe(at);

    // And it goes back to the start
    await page.getByRole('button', { name: 'Back to the start' }).click();
    expect(await scrolled(page)).toBe(0);
  });

  test('is driven from the keyboard', async ({ page }) => {
    // Given a script, no countdown and the screen in focus
    await page.goto('/teleprompter');
    await page.getByLabel('Script', { exact: true }).fill(SCRIPT);
    await page.getByLabel('Countdown').fill('0');
    await page.getByRole('group', { name: 'Teleprompter' }).focus();

    // When the arrow and space keys are pressed
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');

    // Then the speed goes up and the text moves
    await expect(page.getByLabel('Words per minute')).toHaveValue('135');
    await expect.poll(() => scrolled(page)).toBeGreaterThan(5);
  });

  test('tells how long the script takes and keeps it after a reload', async ({ page }) => {
    // Given a script of 130 words at 130 words a minute
    await page.goto('/teleprompter');
    await page.getByLabel('Script', { exact: true }).fill(Array(130).fill('word').join(' '));
    await expect(page.getByText('130 words, about 01:00 at this speed.')).toBeVisible();

    // When the page is reloaded
    await page.goto('/teleprompter');

    // Then the script is still there
    await expect(page.getByText('130 words, about 01:00 at this speed.')).toBeVisible();
  });

  test('records the camera while the text scrolls and downloads the video', async ({ page }) => {
    // Given a script and the camera on
    await page.goto('/teleprompter');
    await page.getByLabel('Script', { exact: true }).fill(SCRIPT);
    await page.getByLabel('Countdown').fill('0');
    await page.getByRole('button', { name: 'Turn on the camera' }).click();

    // When a recording is made
    await page.getByRole('button', { name: 'Start recording' }).click();
    await expect.poll(() => scrolled(page)).toBeGreaterThan(30);
    await expect(page.locator('.tp-rec')).toContainText('00:01');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();

    // Then the video can be watched and downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /^Download (MP4|WEBM)$/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^teleprompter\.(mp4|webm)$/);
    expect(readFileSync(await file.path()).length).toBeGreaterThan(5000);
  });
});
