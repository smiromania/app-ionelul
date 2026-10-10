import { expect, test } from './fixtures.js';

test.describe('Unit converter', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/unit-converter');
    await page.getByRole('tab', { name: 'Length' }).click();
    await page.getByLabel('From', { exact: true }).selectOption('m');
    await page.getByLabel('To', { exact: true }).selectOption('km');
  });

  for (const typed of ['1.000.000', '1,000,000', '1 000 000']) {
    test(`reads "${typed}" as one million`, async ({ page }) => {
      // Given metres to kilometres

      // When an amount with repeated thousands marks is typed
      await page.getByLabel('Amount').fill(typed);

      // Then it converts as 1,000,000 m
      await expect(page.locator('.uc-result strong')).toHaveText('1,000 km');
    });
  }
});
