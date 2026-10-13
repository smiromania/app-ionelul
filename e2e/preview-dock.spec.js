import { pngFile } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Preview dock', () => {
  test.describe('on a phone', () => {
    test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

    test('shows the QR code in the corner once it scrolls away and taps back to it', async ({ page }) => {
      // Given a QR code being designed on a phone
      await page.goto('/qr-generator');
      await page.getByLabel('Website address').fill('https://example.com');
      const preview = page.locator('.qr-preview');
      await expect(preview.locator('img')).toBeVisible();
      const dock = page.getByTestId('preview-dock');
      await expect(dock).toBeHidden();

      // When the page scrolls down to the quiet zone setting, past the preview
      await page.getByText('Quiet zone', { exact: true }).scrollIntoViewIfNeeded();
      await expect(preview).not.toBeInViewport();

      // Then a small copy of the code stays in the top-right corner, just under the navbar
      await expect(dock).toBeVisible();
      const nav = await page.getByRole('navigation').first().boundingBox();
      const box = await dock.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(nav.y + nav.height);
      expect(box.y).toBeLessThan(nav.y + nav.height + 24);
      expect(412 - (box.x + box.width)).toBeLessThan(24);
      expect(await dock.locator('canvas').evaluate((canvas) => canvas.width > 0 && canvas.height > 0)).toBe(true);

      // When the copy is tapped
      await page.getByRole('button', { name: 'Back to the preview' }).tap();

      // Then the full preview is back on screen and the copy goes away
      await expect(preview).toBeInViewport();
      await expect(dock).toBeHidden();
    });

    test('mirrors a canvas preview and stays hidden after it is closed', async ({ page }) => {
      // Given a photo with a caption on a phone, scrolled past its preview
      await page.goto('/text-on-image');
      await page.locator('input[type="file"]').first().setInputFiles(pngFile(800, 600, [20, 20, 20], 'poza.png'));
      await page.getByLabel('Text', { exact: true }).fill('BUNĂ ZIUA');
      await page.getByRole('button', { name: 'Download', exact: true }).scrollIntoViewIfNeeded();
      await expect(page.locator('canvas.pe-canvas')).not.toBeInViewport();
      const dock = page.getByTestId('preview-dock');
      await expect(dock).toBeVisible();
      const ratio = await dock.locator('canvas').evaluate((canvas) => canvas.width / canvas.height);
      expect(ratio).toBeCloseTo(800 / 600, 1);

      // When the copy is closed and the page scrolls a little further
      await page.getByRole('button', { name: 'Hide the preview' }).tap();
      await page.evaluate(() => window.scrollBy(0, 200));

      // Then the copy does not come back
      await expect(dock).toBeHidden();
    });

    test('shows the document scan in the corner while the settings are changed', async ({ page }) => {
      // Given a scanned page on a phone, with its crop applied
      await page.goto('/document-scanner');
      await page.locator('input[type="file"]').first().setInputFiles(pngFile(600, 800, [240, 240, 235], 'pagina.png'));
      await page.getByRole('button', { name: 'Apply crop' }).tap();
      const scan = page.locator('.scan-result canvas');
      await expect(scan).toBeVisible();

      // When the page scrolls to the bottom, past the scan
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(scan).not.toBeInViewport();

      // Then a small copy of the scan, in its proportions, stays in the corner
      const dock = page.getByTestId('preview-dock');
      await expect(dock).toBeVisible();
      const ratios = await page.evaluate(() => {
        const ratio = (canvas) => canvas.width / canvas.height;
        return [ratio(document.querySelector('.scan-result canvas')), ratio(document.querySelector('.preview-dock canvas'))];
      });
      expect(ratios[1]).toBeCloseTo(ratios[0], 1);
    });
  });

  test('never shows on a wide screen', async ({ page }) => {
    // Given a photo with a caption on a desktop screen
    await page.goto('/text-on-image');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(800, 600, [20, 20, 20], 'poza.png'));
    await page.getByLabel('Text', { exact: true }).fill('BUNĂ ZIUA');

    // When the page scrolls to the bottom, past the preview
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.locator('canvas.pe-canvas')).not.toBeInViewport();

    // Then no corner copy appears
    await expect(page.getByTestId('preview-dock')).toBeHidden();
  });
});
