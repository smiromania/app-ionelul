import { expect, test } from './fixtures.js';

test.describe('Regex tester', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/regex-tester');
  });

  test('highlights matches and previews a replacement with groups', async ({ page }) => {
    // Given a pattern with two groups and text with two dates
    await page.getByLabel('Regular expression').fill(String.raw`(\d{2})\.(\d{2})\.(\d{4})`);
    await page.getByLabel('Text to test').fill('Born 08.10.1990, moved 01.03.2015.');

    // When the matches are replaced with the groups reordered
    await page.getByLabel('Replace matches').check();
    await page.getByLabel('Replace with').fill('$3-$2-$1');

    // Then both dates are found and rewritten
    await expect(page.getByText('2 match(es)')).toBeVisible();
    await expect(page.locator('.rx-highlight mark')).toHaveText(['08.10.1990', '01.03.2015']);
    await expect(page.getByLabel('Result', { exact: true })).toHaveValue('Born 1990-10-08, moved 2015-03-01.');
  });

  test('stops a catastrophic pattern instead of freezing', async ({ page }) => {
    // Given a pattern that backtracks exponentially
    await page.getByLabel('Text to test').fill(`${'a'.repeat(40)}!`);

    // When it runs on text it cannot match
    await page.getByLabel('Regular expression').fill('(a+)+$');

    // Then the page stays responsive and explains the timeout
    await expect(page.getByText('This pattern takes too long on this text')).toBeVisible({ timeout: 5000 });
    await page.getByLabel('Regular expression').fill('a+');
    await expect(page.getByText('1 match(es)')).toBeVisible();
  });
});
