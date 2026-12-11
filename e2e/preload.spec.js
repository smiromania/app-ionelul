import { expect, test } from './fixtures.js';

test.describe('Page preloading', () => {
  test('fetches a tool page’s code while its link is hovered, before any click', async ({ page }) => {
    // Given the English home page
    await page.goto('/');
    const link = page.getByRole('region', { name: 'Image' }).getByRole('link', { name: 'Background Remover' });
    const chunk = page.waitForRequest(/\/assets\/BackgroundRemover-[\w-]+\.js$/);

    // When the reader hovers the Background Remover link
    await link.hover();

    // Then the tool's code is requested and the page is still the home page
    await chunk;
    await expect(page).toHaveURL(/\/$/);
  });
});
