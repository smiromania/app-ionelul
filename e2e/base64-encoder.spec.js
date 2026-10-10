import { expect, test } from './fixtures.js';

test.describe('Base64 encoder', () => {
  test('encodes UTF-8 text and decodes it back', async ({ page }) => {
    // Given text with diacritics and an emoji
    await page.goto('/base64-encoder');
    const input = page.getByLabel('Input', { exact: true });
    const output = page.getByLabel('Result', { exact: true });
    await input.fill('Ștefan 🎉');

    // When it is encoded and the result is fed back to be decoded
    await expect(output).toHaveValue(Buffer.from('Ștefan 🎉').toString('base64'));
    await page.getByRole('button', { name: 'Use result as input' }).click();

    // Then decoding gives the original text
    await expect(page.getByRole('tab', { name: 'Decode' })).toHaveAttribute('aria-selected', 'true');
    await expect(output).toHaveValue('Ștefan 🎉');
  });
});
