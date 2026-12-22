import { expect, test } from './fixtures.js';

test.describe('Car diagnostics', () => {
  test('the page opens Bord in a new tab, in the language it has', async ({ page }) => {
    // Given the page in Romanian and in German
    await page.goto('/ro/car-diagnostics');
    const romanian = page.getByRole('link', { name: 'Deschide Bord' });

    // When the links to Bord are read
    await expect(romanian).toHaveAttribute('href', 'https://obd.ionelul.com/');
    await expect(romanian).toHaveAttribute('target', '_blank');
    await page.goto('/de/car-diagnostics');

    // Then Romanian leads to the Romanian site and the other languages to the English one
    await expect(page.getByRole('link', { name: 'Bord öffnen' })).toHaveAttribute('href', 'https://obd.ionelul.com/en');
  });

  test('the page says which adapters the browser can reach', async ({ page }) => {
    // Given a browser with Web Bluetooth and without Web Serial
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'bluetooth', { value: {}, configurable: true });
      delete Navigator.prototype.serial;
    });

    // When the page is opened
    await page.goto('/car-diagnostics');
    const adapter = (name) => page.locator('.obd-connect li').filter({ hasText: name });

    // Then only Bluetooth LE is available
    await expect(adapter('Bluetooth LE')).toContainText('Available');
    await expect(adapter('Bluetooth Classic or USB cable')).toContainText('Not available here: use Chrome or Edge');
    await expect(adapter('Wi-Fi')).toContainText('With a small program on your computer');
  });

  test('the dashboard picture loads', async ({ page }) => {
    // Given the page
    await page.goto('/car-diagnostics');

    // When the picture is looked at
    const picture = page.getByRole('img', { name: /The Bord dashboard/ });

    // Then it has loaded
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate((image) => image.naturalWidth)).toBe(1920);
  });
});
