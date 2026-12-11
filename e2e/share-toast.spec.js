import { expect, test } from './fixtures.js';

/** Stands in for the system share sheet, which Playwright's Chromium lacks. */
async function fakeShareSheet(page) {
  await page.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = (data) => Boolean(data?.files?.length);
    navigator.share = async (data) => {
      window.__shared.push(data.files.map((file) => file.name));
    };
  });
}

test.describe('Share after download', () => {
  test('offers to share the downloaded file and hands it to the share sheet', async ({ page }) => {
    // Given a barcode on a browser that can share files
    await fakeShareSheet(page);
    await page.goto('/barcode-generator');
    await page.getByLabel('Format', { exact: true }).selectOption('png');

    // When the barcode is downloaded and Share is pressed
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const name = (await download).suggestedFilename();
    const toast = page.getByRole('status').filter({ hasText: `Saved ${name}` });
    await toast.getByRole('button', { name: 'Share' }).click();

    // Then the same file reaches the share sheet and the toast goes away
    await expect.poll(() => page.evaluate(() => window.__shared)).toEqual([[name]]);
    await expect(toast).toHaveCount(0);
  });

  test('stays hidden where the browser cannot share files', async ({ page }) => {
    // Given a barcode on a browser without file sharing
    await page.addInitScript(() => {
      navigator.canShare = () => false;
    });
    await page.goto('/barcode-generator');
    await page.getByLabel('Format', { exact: true }).selectOption('png');

    // When the barcode is downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    await download;

    // Then no Share button is offered
    await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
  });
});
