import { expect, test } from './fixtures.js';

test.describe('Craft apps', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a Craft page has only a slim navbar and no footer', async ({ page }) => {
    // Given a Craft app's page
    await page.goto('/photocraft');

    // When the layout is measured
    const navbar = page.locator('nav.navbar');
    const stage = page.locator('.craft-stage');

    // Then the slim navbar names the app, the footer is gone and the stage fills the rest of the screen
    await expect(navbar).toHaveClass(/navbar--slim/);
    await expect(navbar.locator('.navbar-app__name')).toContainText('PhotoCraft');
    await expect(page.locator('footer.footer')).toHaveCount(0);
    const nav = await navbar.boundingBox();
    const box = await stage.boundingBox();
    expect(nav.height).toBeLessThan(50);
    expect(box.width).toBeGreaterThan(1400);
    expect(box.y + box.height).toBeGreaterThan(895);
  });
});
