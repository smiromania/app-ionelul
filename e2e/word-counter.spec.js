import { expect, test } from './fixtures.js';

test.describe('Word counter', () => {
  test('counts hyphenated Romanian words, sentences and paragraphs', async ({ page }) => {
    // Given the word counter
    await page.goto('/word-counter');
    const stat = (name) => page.locator('dl > div').filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).getByRole('definition');

    // When Romanian and English text with two paragraphs is typed
    await page.getByLabel('Your text').fill("Într-o zi, Ana a plecat.\n\nDon't stop. Go!");

    // Then hyphenated and apostrophe words count once and the SMS hint switches to Unicode
    await expect(stat('Words')).toHaveText('8');
    await expect(stat('Sentences')).toHaveText('3');
    await expect(stat('Paragraphs')).toHaveText('2');
    await expect(stat('Lines')).toHaveText('3');
    await expect(stat('Longest word')).toHaveText('Într-o');
    await expect(page.getByText('Contains special characters (e.g. ă, ș, emoji)')).toBeVisible();
  });
});
