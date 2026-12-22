import { CATEGORIES, FEATURED, tools } from '../src/data/tools.js';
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

  test('shows only the chosen category and everything again with All', async ({ page }) => {
    // Given the English home page
    await page.goto('/');
    const filters = page.getByRole('group', { name: 'Filter by category' });
    const all = filters.getByRole('button', { name: /^All/ });
    await expect(all).toHaveAttribute('aria-pressed', 'true');

    // When the Audio filter is chosen
    await filters.getByRole('button', { name: /^Audio \d+$/ }).click();

    // Then only the Audio tools are listed
    await expect(page.locator('.tool-category').getByRole('heading', { level: 2 })).toHaveText(['Audio']);
    await expect(page.locator('.tool-card')).toHaveCount(tools.filter((tool) => tool.category === 'audio').length);

    // When All is chosen
    await all.click();

    // Then Featured and every category are back
    await expect(page.locator('.tool-category')).toHaveCount(CATEGORIES.length + 1);
    await expect(page).toHaveURL('/');
  });

  test('keeps the category filter after going back from a tool and after a reload', async ({ page }) => {
    // Given the home page filtered by Legal
    await page.goto('/');
    const legal = page.getByRole('group', { name: 'Filter by category' }).getByRole('button', { name: /^Legal/ });
    const headings = page.locator('.tool-category').getByRole('heading', { level: 2 });
    await legal.click();
    await expect(page).toHaveURL('/?category=legal');

    // When a tool is opened and the reader goes back
    await page.getByRole('link', { name: en.tools['deadline-calculator'].name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: en.tools['deadline-calculator'].name })).toBeVisible();
    await page.goBack();

    // Then the filter is still on
    await expect(legal).toHaveAttribute('aria-pressed', 'true');
    await expect(headings).toHaveText(['Legal']);

    // When the page is reloaded
    await page.reload();

    // Then the filter is still on
    await expect(legal).toHaveAttribute('aria-pressed', 'true');
    await expect(headings).toHaveText(['Legal']);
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
