import { expect, test } from './fixtures.js';

test.describe('Contrast checker', () => {
  test('flags grey on white for body text and fixes it with a suggestion', async ({ page }) => {
    // Given grey text on a white background
    await page.goto('/contrast-checker');
    await page.getByLabel('Text colour', { exact: true }).fill('#777777');
    await page.getByLabel('Background colour', { exact: true }).fill('#ffffff');
    const aaNormal = page.locator('.cc-criteria li').filter({ hasText: 'AA · normal text' }).first();

    // When the ratio is computed
    // Then it falls just short of AA for normal text
    await expect(page.locator('.cc-ratio strong')).toHaveText('4.48:1');
    await expect(page.locator('.cc-verdict')).toHaveText('Large text only');
    await expect(aaNormal).toHaveClass('fail');

    // When the suggested text colour for 4.5:1 is used
    await page.locator('.cc-suggest').filter({ hasText: 'Reach 4.5:1' }).getByRole('button', { name: /^Aa Text #/ }).click();

    // Then AA for normal text passes
    await expect(aaNormal).toHaveClass('ok');
    const ratio = Number((await page.locator('.cc-ratio strong').innerText()).replace(':1', ''));
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});
