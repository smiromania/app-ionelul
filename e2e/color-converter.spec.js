import { expect, test } from './fixtures.js';

test.describe('Colour converter', () => {
  test('converts a named colour to every format and back from OKLCH', async ({ page }) => {
    // Given the colour converter
    await page.goto('/color-converter');
    const input = page.getByLabel('Colour', { exact: true });
    const format = (name) => page.locator('.cv-format').filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).locator('code');

    // When a CSS colour name is typed
    await input.fill('teal');

    // Then the formats match CSS Color 4
    await expect(format('HEX')).toHaveText('#008080');
    await expect(format('RGB')).toHaveText('rgb(0 128 128)');
    await expect(format('HSL')).toHaveText('hsl(180 100% 25%)');
    await expect(format('CMYK')).toHaveText('cmyk(100% 0% 0% 50%)');
    await expect(format('OKLCH')).toHaveText('oklch(54.31% 0.0927 194.8)');

    // When the OKLCH value is typed back
    await input.fill('oklch(54.31% 0.0927 194.77)');

    // Then it lands on the same sRGB colour
    await expect(format('HEX')).toHaveText('#008080');
  });
});
