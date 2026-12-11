import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.js';

const changelog = JSON.parse(readFileSync(new URL('../src/data/changelog.json', import.meta.url), 'utf8'));
const addedOn = (id) => changelog.find((day) => day.changes.some((change) => change.id === id && change.type === 'added')).date;
const day = (date, plus) => new Date(Date.parse(date) + plus * 24 * 60 * 60 * 1000);

test.describe('News of the new tools', () => {
  test('the news toast shows once and stays closed after the visitor closes it', async ({ context }) => {
    // Given a first visit, with the toast never closed
    const page = await context.newPage();
    await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
    await page.goto('/');
    const toast = page.getByRole('complementary', { name: 'New tools' });
    await expect(toast).toContainText('14 new apps');

    // When it is closed and the site visited again
    await toast.getByRole('button', { name: 'Close' }).click();
    await page.goto('/feedback');

    // Then it stays closed
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(toast).toHaveCount(0);
  });

  test('the news toast leads to the new apps on the home page', async ({ context }) => {
    // Given the toast on another page
    const page = await context.newPage();
    await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
    await page.goto('/mcp');

    // When its link is followed
    await page.getByRole('complementary', { name: 'New tools' }).getByRole('button', { name: 'See the new apps' }).click();

    // Then the Design section of the home page is in view and the toast is gone
    await expect(page).toHaveURL(/\/#category-design$/);
    await expect(page.getByRole('heading', { level: 2, name: '# Design' })).toBeInViewport();
    await expect(page.getByRole('complementary', { name: 'New tools' })).toHaveCount(0);
  });

  test('a tool card says New for two weeks after the tool goes live', async ({ page }) => {
    // Given the day after the Craft apps went live
    const added = addedOn('photocraft');
    await page.clock.setFixedTime(day(added, 1));
    await page.goto('/');
    const card = (name) => page.getByRole('link', { name: new RegExp(`^${name}`) });

    // When the cards are read
    const craft = card('PhotoCraft');
    const older = card('PDF tools');

    // Then the new app says New and an older tool does not
    await expect(craft.locator('.tool-card__new')).toHaveText('New');
    await expect(older.locator('.tool-card__new')).toHaveCount(0);

    // When two weeks have passed
    await page.clock.setFixedTime(day(added, 15));
    await page.reload();

    // Then the card no longer says New
    await expect(card('PhotoCraft').locator('.tool-card__version')).toBeVisible();
    await expect(card('PhotoCraft').locator('.tool-card__new')).toHaveCount(0);
  });

  test('the MCP page lists the Craft tools, marked New, with a link to the apps', async ({ page }) => {
    // Given the MCP page while the Craft apps are new
    await page.clock.setFixedTime(day(addedOn('photocraft'), 1));
    await page.goto('/mcp');

    // When the Craft entry is read
    const entry = page.locator('.mcp-tools li').filter({ hasText: 'craft_call' });

    // Then it names the three tools, says New and leads to the apps
    await expect(entry.locator('code')).toHaveText(['craft_apps', 'craft_tools', 'craft_call']);
    await expect(entry.locator('.tool-card__new')).toHaveText('New');
    await expect(entry.getByRole('link', { name: 'The Craft apps' })).toHaveAttribute('href', '/#category-design');
  });
});
