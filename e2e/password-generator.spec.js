import { expect, test } from './fixtures.js';

test.describe('Password generator', () => {
  test('respects length, chosen sets and excluded characters', async ({ page }) => {
    // Given passwords of 16 letters and digits, never using a, b or c
    await page.goto('/password-generator');
    await page.getByLabel('Length').fill('16');
    await page.getByLabel('Symbols (!@#$...)').uncheck();
    await page.getByLabel('Never use these characters').fill('abc');

    // When five passwords are generated
    await page.getByLabel('How many').selectOption('5');

    // Then each one fits the rules and the strength matches 16 × log2(59) bits
    await expect(page.locator('.pw-list code')).toHaveCount(5);
    await expect(page.locator('.pw-strength')).toContainText('Strong · 94 bits of entropy');
    const passwords = await page.locator('.pw-list code').allInnerTexts();
    for (const password of passwords) {
      expect(password).toMatch(/^[A-Zd-z0-9]{16}$/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[d-z]/);
      expect(password).toMatch(/\d/);
    }
  });
});
