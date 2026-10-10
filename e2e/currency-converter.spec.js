import { expect, test } from './fixtures.js';

const RATES = [
  { date: '2026-10-09', base: 'EUR', quote: 'RON', rate: 4.975 },
  { date: '2026-10-09', base: 'EUR', quote: 'USD', rate: 1.1 },
];

test.describe('Currency converter', () => {
  test('converts with ECB rates and shows their date', async ({ page }) => {
    // Given the ECB rates API answers with EUR rates
    await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: RATES }));
    await page.goto('/unit-converter');

    // When 100 EUR is converted to RON
    await page.getByRole('tab', { name: 'Currency' }).click();
    await page.getByLabel('From', { exact: true }).selectOption('EUR');
    await page.getByLabel('To', { exact: true }).selectOption('RON');
    await page.getByLabel('Amount').fill('100');

    // Then the result and the rate use the API's numbers
    await expect(page.locator('.uc-result strong')).toHaveText('RON 497.50');
    await expect(page.getByText('1 EUR = 4.975 RON')).toBeVisible();
    await expect(page.getByText('European Central Bank reference rates of 2026-10-09.')).toBeVisible();
  });

  test('explains a failed rates download and recovers on retry', async ({ page }) => {
    // Given the rates API is unreachable at first
    let online = false;
    await page.route('https://api.frankfurter.dev/**', (route) => (online ? route.fulfill({ json: RATES }) : route.abort()));
    await page.goto('/unit-converter');

    // When the currency tab opens offline
    await page.getByRole('tab', { name: 'Currency' }).click();

    // Then the failure is explained
    await expect(page.getByRole('alert')).toHaveText('The exchange rates could not be loaded. Check your connection and try again.');

    // When the connection is back and the user retries
    online = true;
    await page.getByRole('button', { name: 'Try again' }).click();

    // Then rates load and conversion works
    await page.getByLabel('Amount').fill('11');
    await expect(page.locator('.uc-result strong')).toHaveText('$12.10');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
