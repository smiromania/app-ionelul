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

  test('the start button loads the app from this site in the page', async ({ page }) => {
    // Given a Craft app's page, before it starts
    await page.goto('/gridcraft');
    await expect(page.locator('.craft-frame')).toHaveCount(0);

    // When the app is started
    await page.getByRole('button', { name: 'Open GridCraft' }).click();

    // Then the app's own page loads in a frame of this site
    const frame = page.locator('iframe.craft-frame');
    await expect(frame).toHaveAttribute('src', '/craft/gridcraft/index.html');
    await expect(frame.contentFrame().locator('canvas')).toBeAttached({ timeout: 30_000 });
  });

  test('only the Craft apps may be framed, and only by this site', async ({ request }) => {
    // Given a Craft app's files and a tool page
    const app = '/craft/gridcraft/index.html';
    const tool = '/gridcraft';

    // When their headers are read
    const appHeaders = (await request.get(app)).headers();
    const toolHeaders = (await request.get(tool)).headers();

    // Then the app allows this origin to frame it and the site still refuses every frame
    expect(appHeaders['x-frame-options']).toBe('SAMEORIGIN');
    expect(appHeaders['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(appHeaders['content-security-policy']).not.toContain('unsafe-inline\'; script');
    expect(toolHeaders['x-frame-options']).toBe('DENY');
    expect(toolHeaders['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  test('the home page lists the Craft apps in their new categories', async ({ page }) => {
    // Given the home page
    await page.goto('/');

    // When the new categories are read
    const category = (name) => page.getByRole('region', { name: `# ${name}`, exact: true });

    // Then each one holds its apps
    await expect(category('Design').getByRole('link', { name: /PhotoCraft/ })).toBeVisible();
    await expect(category('Motion & 3D').getByRole('link', { name: /EffectCraft/ })).toBeVisible();
    await expect(category('Office').getByRole('link', { name: /PdfCraft/ })).toBeVisible();
    await expect(category('Audio studio').getByRole('link', { name: /SoundCraft/ })).toBeVisible();
    await expect(category('CAD & drafting').getByRole('link', { name: /CADCraft/ })).toBeVisible();
  });
});
