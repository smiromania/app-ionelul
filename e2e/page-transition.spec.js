import { expect, test } from './fixtures.js';

test.describe('Page transition', () => {
  test('covers the screen with the matrix wave, swaps the page underneath and clears it', async ({ page }) => {
    // Given the English home page
    await page.goto('/');

    // When a tool is opened from the catalogue
    await page.getByRole('region', { name: 'Image' }).getByRole('link', { name: 'Background Remover' }).click();

    // Then the wave plays, the tool page replaces the home page and the wave is removed
    await expect(page.locator('canvas.matrix-wave')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Background Remover' })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search tools' })).toHaveCount(0);
    await expect(page.locator('canvas.matrix-wave')).toHaveCount(0);
  });

  test('skips the wave when the reader prefers reduced motion', async ({ page }) => {
    // Given the English home page with reduced motion requested
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    // When a tool is opened from the catalogue
    await page.getByRole('region', { name: 'Image' }).getByRole('link', { name: 'Background Remover' }).click();

    // Then the tool page shows without any wave
    await expect(page.getByRole('heading', { level: 1, name: 'Background Remover' })).toBeVisible();
    await expect(page.locator('canvas.matrix-wave')).toHaveCount(0);
  });
});
