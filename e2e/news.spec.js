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
});
