import { expect, test } from './fixtures.js';

test.describe('Romanian diacritics', () => {
  test('adds diacritics from the dictionary and fixes cedilla letters', async ({ page }) => {
    // Given Romanian text typed without diacritics, plus an old cedilla ş
    await page.goto('/romanian-diacritics');
    await page.getByLabel('Romanian text').fill('Buna ziua, as dori sa stiu cand ajunge coletul in Braşov.');

    // When diacritics are added
    await page.getByRole('button', { name: 'Add diacritics' }).click();

    // Then the unambiguous words are corrected and ş becomes ș
    const output = page.locator('.dia-output');
    await expect(output).toContainText('Bună ziua');
    await expect(output).toContainText('știu când ajunge coletul');
    await expect(output).toContainText('Brașov.');
    await expect(output).not.toContainText('ş');
    await expect(page.getByRole('status')).toHaveText(/\d+ word\(s\) changed · \d+ to check\./);
  });
});
