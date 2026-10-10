import { expect, test } from './fixtures.js';

test.describe('Timestamp converter', () => {
  test('converts a Unix timestamp to dates and a summer date back with DST', async ({ page }) => {
    // Given the converter showing dates in Europe/Bucharest
    await page.goto('/timestamp-converter');
    await expect(page.getByLabel('Show dates in')).toHaveValue('Europe/Bucharest');
    const panel = (title) => page.locator('.panel-group').filter({ has: page.getByRole('heading', { name: title }) });
    const row = (label, scope = panel('Timestamp to date')) => scope.locator('.ts-row').filter({ has: page.getByText(label, { exact: true }) }).locator('code');

    // When a 10-digit timestamp is typed
    await page.getByLabel('Unix timestamp').fill('1700000000');

    // Then it is read as seconds and shown in UTC and in the local zone
    await expect(row('Unit')).toHaveText('Seconds');
    await expect(row('UTC')).toHaveText('2023-11-14 22:13:20 UTC');
    await expect(row('Europe/Bucharest')).toHaveText('2023-11-15 00:13:20 (UTC+02)');

    // When a summer wall time is turned back into a timestamp
    await page.getByLabel('Date and time').fill('2026-07-01T12:00');

    // Then the summer offset of +03 is applied
    const back = panel('Date to timestamp');
    await expect(row('Unix seconds', back)).toHaveText(String(Date.UTC(2026, 6, 1, 9) / 1000));
    await expect(row('ISO 8601', back)).toHaveText('2026-07-01T09:00:00.000Z');
  });
});
