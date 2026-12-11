import { FEATURED } from '../src/data/tools.js';
import en from '../src/i18n/locales/en.js';
import { expect, test } from './fixtures.js';

const featuredNames = FEATURED.map((id) => en.tools[id].name);

test.describe('Home page', () => {
  test('shows the featured tools first and keeps them in their own categories', async ({ page }) => {
    // Given the English home page
    await page.goto('/');

    // When its tool categories are read
    const categories = page.locator('.tool-category');
    const featured = page.getByRole('region', { name: 'Featured' });

    // Then Featured is the first category, lists its tools in order and each tool is still in its own category
    await expect(categories.first().getByRole('heading', { level: 2 })).toHaveText('Featured');
    await expect(featured.locator('.tool-card__name')).toHaveText(featuredNames);
    await expect(page.getByRole('region', { name: 'Image' }).getByRole('link', { name: 'Background Remover' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Documents' }).getByRole('link', { name: 'PDF Tools' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Audio' }).getByRole('link', { name: 'Text to Speech' })).toBeVisible();
  });

  test('hides Featured while searching so no tool shows twice', async ({ page }) => {
    // Given the English home page
    await page.goto('/');

    // When the tools are searched for "background"
    await page.getByRole('searchbox', { name: 'Search tools' }).fill('background');

    // Then Featured is gone and Background Remover is listed once
    await expect(page.getByRole('region', { name: 'Featured' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Background Remover', exact: true })).toHaveCount(1);
  });

  test('links to the public repository from the footer in the reader’s language', async ({ page }) => {
    // Given the Romanian home page
    await page.goto('/ro');

    // When the footer is read
    const contribute = page.getByRole('contentinfo').getByRole('link', { name: 'Contribuie' });

    // Then its contribute link opens the public repository in a new tab
    await expect(contribute).toHaveAttribute('href', 'https://github.com/smiromania/app-ionelul');
    await expect(contribute).toHaveAttribute('target', '_blank');
  });

  test('offers a GitHub contribute button next to Send feedback', async ({ page }) => {
    // Given the English home page
    await page.goto('/');

    // When the "Missing something?" callout is read
    const callout = page.getByRole('complementary', { name: 'Missing something?' });
    const contribute = callout.getByRole('link', { name: 'Contribute on GitHub' });

    // Then it offers both Send feedback and a contribute button that opens the public repository in a new tab
    await expect(callout.getByRole('link', { name: 'Send feedback' })).toBeVisible();
    await expect(contribute).toBeVisible();
    await expect(contribute).toHaveAttribute('href', 'https://github.com/smiromania/app-ionelul');
    await expect(contribute).toHaveAttribute('target', '_blank');
  });
});
