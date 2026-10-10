import { withExif } from './support/exif.js';
import { downloaded, imageInfo, jpegBytes } from './support/images.js';
import { expect, test } from './fixtures.js';

test.describe('Image metadata', () => {
  test('shows what a photo reveals and saves a clean copy', async ({ page }) => {
    // Given a phone photo with camera, author, date and GPS tags
    await page.goto('/image-metadata');
    const photo = withExif(await jpegBytes(page, 320, 240), {
      make: 'Samsung',
      model: 'Galaxy S24',
      artist: 'Ion Popescu',
      taken: '2026:08:15 10:30:00',
      lat: 45.642,
      lon: 25.5887,
    });

    // When it is opened
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: photo });

    // Then location, author, date and device are reported
    const findings = page.locator('.meta-findings li');
    await expect(findings).toContainText(['Where it was taken (GPS location)', 'An author or owner name', 'When it was taken', 'The phone or camera model and software']);
    await expect(page.locator('.meta-coords')).toHaveText('45.642000, 25.588700');
    await expect(page.locator('.meta-details')).toContainText('Ion Popescu');

    // When the clean copy is downloaded and opened again
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download clean copy' }).click();
    const file = await download;
    const clean = await downloaded(file);
    await page.getByRole('button', { name: 'Remove' }).first().click();
    await page.locator('input[type="file"]').first().setInputFiles({ name: file.suggestedFilename(), mimeType: 'image/jpeg', buffer: clean });

    // Then nothing personal is left and the picture is unchanged in size
    expect(file.suggestedFilename()).toBe('IMG_0001-clean.jpg');
    await expect(page.getByText('No personal metadata found in this image.')).toBeVisible();
    expect(clean.includes('Ion Popescu')).toBe(false);
    expect(await imageInfo(page, clean)).toMatchObject({ type: 'jpeg', width: 320, height: 240 });
  });
});
