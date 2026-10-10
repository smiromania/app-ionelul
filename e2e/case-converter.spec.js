import { expect, test } from './fixtures.js';

test.describe('Case converter', () => {
  test('sentence case leaves words with diacritics alone', async ({ page }) => {
    // Given English text with Romanian and French words in it
    await page.goto('/case-converter');
    const editor = page.getByLabel('Text', { exact: true });
    await editor.fill('HELLO. ANA ȘI ION SAID I AM HERE. CAFÉ I THINK');

    // When it is changed to sentence case
    await page.getByRole('button', { name: 'Sentence case' }).click();

    // Then only the lone "i" words become capital I
    await expect(editor).toHaveValue('Hello. Ana și ion said I am here. Café I think');
  });
});
