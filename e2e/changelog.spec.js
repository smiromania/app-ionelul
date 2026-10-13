import { expect, test } from './fixtures.js';

test.describe('Changelog', () => {
  test('lists the days newest first, with the two latest open', async ({ page }) => {
    // Given the changelog page
    await page.goto('/changelog');

    // When the days are read
    const days = page.locator('.changelog__day');
    const dates = await days.locator('time').evaluateAll((times) => times.map((time) => time.getAttribute('datetime')));

    // Then they run from the newest to the oldest
    expect(dates.length).toBeGreaterThan(2);
    expect(dates).toEqual([...dates].sort().reverse());

    // Then only the two latest days are expanded
    await expect(days.nth(0).locator('details')).toHaveAttribute('open', '');
    await expect(days.nth(1).locator('details')).toHaveAttribute('open', '');
    await expect(days.nth(2).locator('details')).not.toHaveAttribute('open', '');
  });
});
