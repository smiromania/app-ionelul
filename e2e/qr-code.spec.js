import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures.js';

test.describe('QR generator and scanner', () => {
  test('a downloaded Wi-Fi code scans back to the same escaped payload', async ({ page }) => {
    // Given a Wi-Fi QR code whose name and password need escaping
    await page.goto('/qr-generator');
    await page.getByRole('button', { name: 'Wi-Fi' }).click();
    await page.getByLabel('Network name (SSID)').fill('Casa;Ion');
    await page.getByLabel('Password', { exact: true }).fill('p:a,ss"1');
    await expect(page.getByText('Scans correctly')).toBeVisible();

    // When it is downloaded as PNG and opened in the scanner
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const png = await readFile(await (await download).path());
    await page.goto('/qr-scanner');
    await page.getByRole('tab', { name: 'Image' }).click();
    await page.locator('input[type="file"]:not([capture])').setInputFiles({ name: 'qr-wifi.png', mimeType: 'image/png', buffer: png });

    // Then the scanner reads the exact Wi-Fi payload
    await expect(page.locator('.scan-raw')).toHaveText(String.raw`WIFI:T:WPA;S:Casa\;Ion;P:p\:a\,ss\"1;;`);
    await expect(page.locator('.scan-fields')).toContainText('Casa;Ion');
  });
});
