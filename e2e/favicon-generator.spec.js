import { unzipSync, strFromU8 } from 'fflate';
import { downloaded, imageInfo } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Favicon generator', () => {
  test('packs every icon size, the .ico and a named manifest', async ({ page }) => {
    // Given a letter icon for a named site
    await page.goto('/favicon-generator');
    await page.getByLabel('Letter, emoji or short text').fill('Ș');
    await page.getByLabel('Site name (for the manifest)').fill('Atelier Ș');

    // When the pack is downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download the pack (.zip)' }).click();
    const files = unzipSync(await downloaded(await download));

    // Then each PNG has its size, the .ico is valid and the manifest names the site
    const sizes = { 'favicon-16x16.png': 16, 'favicon-32x32.png': 32, 'apple-touch-icon.png': 180, 'android-chrome-192x192.png': 192, 'android-chrome-512x512.png': 512 };
    for (const [name, size] of Object.entries(sizes)) {
      expect(await imageInfo(page, Buffer.from(files[name])), name).toMatchObject({ type: 'png', width: size, height: size });
    }
    const ico = Buffer.from(files['favicon.ico']);
    expect([ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([1, 3]);
    expect(JSON.parse(strFromU8(files['site.webmanifest']))).toMatchObject({ name: 'Atelier Ș', short_name: 'Atelier Ș', display: 'standalone' });
  });
});
