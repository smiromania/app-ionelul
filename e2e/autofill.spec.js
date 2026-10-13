import { expect, test } from './fixtures.js';

const TEXT_INPUTS = 'main input:not([type]), main input[type="text"], main input[type="email"], main input[type="tel"], main input[type="url"]';

/** Inputs that leave autocomplete to the browser's guess. */
const unguarded = (page) =>
  page.locator(TEXT_INPUTS).evaluateAll((inputs) => inputs.filter((input) => !input.hasAttribute('autocomplete')).map((input) => input.id));

test.describe('Autofill', () => {
  test('QR generator fields say how autofill may fill them', async ({ page }) => {
    // Given the QR generator
    await page.goto('/qr-generator');

    for (const type of ['Link', 'Email', 'Phone', 'SMS', 'Contact', 'Event']) {
      // When the content type is picked
      await page.getByRole('button', { name: type, exact: true }).click();

      // Then none of its text fields is left to the browser's guess
      expect(await unguarded(page), type).toEqual([]);
    }
  });

  test('invoice maker fields say how autofill may fill them', async ({ page }) => {
    // Given the invoice maker
    await page.goto('/invoice-maker');

    // When its form is shown
    await expect(page.locator(TEXT_INPUTS).first()).toBeVisible();

    // Then none of its text fields is left to the browser's guess
    expect(await unguarded(page)).toEqual([]);
  });
});
