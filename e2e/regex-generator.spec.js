import { expect, test } from './fixtures.js';

test.describe('Regex generator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/regex-generator');
  });

  test('works out a regex from examples and keeps the should-not ones out', async ({ page }) => {
    // Given dates written with dots and slashes, and a time that must not match
    await page.getByLabel('Should match (one per line)').fill('12.05.2024\n1.1.2023\n31/12/1999');
    await page.getByLabel('Should not match (optional)').fill('12:30');

    // Then the recommended regex takes either separator and every example is handled right
    const recommended = page.locator('.rxg-result', { has: page.getByText('Recommended') });
    await expect(recommended.locator('.rxg-result__pattern')).toHaveText(String.raw`/^\d{1,2}[./]\d{1,2}[./]\d{4}$/`);
    await expect(recommended.locator('.rxg-checks li.bad')).toHaveCount(0);
    await expect(recommended.locator('.rxg-checks li.ok')).toHaveCount(4);
  });

  test('builds a regex from a format and opens it in the tester', async ({ page }) => {
    // Given a number plate format
    await page.getByText('From a description').click();
    await page.getByLabel('Describe what to match').fill('AA 99 AAA');

    // When the format suggestion is opened in the Regex Tester
    const result = page.locator('.rxg-result', { has: page.getByText('Format AA 99 AAA') });
    await expect(result.locator('.rxg-result__pattern')).toHaveText('/^[A-Z]{2} \\d{2} [A-Z]{3}$/');
    await result.getByRole('link', { name: 'Open in Regex Tester' }).click();

    // Then the tester starts with that pattern
    await expect(page).toHaveURL(/\/regex-tester\?/);
    await expect(page.getByLabel('Regular expression')).toHaveValue('^[A-Z]{2} \\d{2} [A-Z]{3}$');
    await expect(page.getByText('1 match(es)')).toBeVisible();
  });

  test('finds library patterns from words in the page language', async ({ page }) => {
    // Given the Romanian page
    await page.goto('/ro/regex-generator');
    await page.getByText('Din descriere').click();

    // When looking for a personal numeric code by its Romanian name
    await page.getByLabel('Descrie ce vrei să găsești').fill('cod numeric personal');

    // Then the CNP pattern comes first
    await expect(page.locator('.rxg-result strong').first()).toHaveText('Cod numeric personal (CNP)');
  });
});
