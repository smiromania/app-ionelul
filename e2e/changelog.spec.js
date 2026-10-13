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

  test('shows an update as the old version going to the new one', async ({ page }) => {
    // Given the changelog
    await page.goto('/changelog');
    const day = page.locator('.changelog__day', { has: page.locator('time[datetime="2026-10-09"]') });

    // When 9 October 2026 is opened
    await day.getByText('9 October 2026').click();

    // Then its counts sum up the day
    await expect(day.locator('summary')).toContainText('49 new');
    await expect(day.locator('summary')).toContainText('2 updated');

    // Then the updated tool shows both versions
    const change = day.getByRole('listitem').filter({ hasText: 'Document Scanner' });
    await expect(change).toContainText('Updated');
    await expect(change.locator('code')).toHaveText('1.0.0 → 1.1.0');
  });

  test('opens from the footer in the reader’s language', async ({ page }) => {
    // Given the Romanian home page
    await page.goto('/ro');

    // When the changelog link in the footer is followed
    await page.getByRole('contentinfo').getByRole('link', { name: 'Modificări' }).click();

    // Then the Romanian changelog opens, with Romanian dates and labels
    await expect(page).toHaveURL(/\/ro\/changelog$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jurnal de modificări');
    const day = page.locator('.changelog__day', { has: page.locator('time[datetime="2026-10-08"]') });
    await expect(day.locator('time')).toHaveText('8 octombrie 2026');
    await expect(day.locator('summary')).toContainText('2 noi');
  });
});
