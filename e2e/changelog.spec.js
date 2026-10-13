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

  test('opens an older day and goes to a tool that went live that day', async ({ page }) => {
    // Given the changelog with the first day, 8 October 2026, still folded
    await page.goto('/changelog');
    const day = page.locator('.changelog__day', { has: page.locator('time[datetime="2026-10-08"]') });
    await expect(day.locator('details')).not.toHaveAttribute('open', '');

    // When the day is opened
    await day.getByText('8 October 2026').click();

    // Then the tool that went live shows as new, with its first version
    const change = day.getByRole('listitem').filter({ hasText: 'Background Remover' });
    await expect(change).toContainText('New');
    await expect(change.locator('code')).toHaveText('1.1.0');

    // When the tool is followed
    await change.getByRole('link', { name: 'Background Remover' }).click();

    // Then its page opens
    await expect(page).toHaveURL(/\/background-remover$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Background Remover');
  });
});
