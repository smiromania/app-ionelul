import { readFile } from 'node:fs/promises';
import { pdfText } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Invoice maker', () => {
  test('rounds VAT per rate and puts the same totals in the PDF', async ({ page }) => {
    // Given an invoice with lines at 21% and 9% VAT
    await page.goto('/invoice-maker');
    const first = page.locator('.inv-item').nth(0);
    await first.getByLabel('Description 1').fill('Consultanță');
    await first.getByLabel('Qty').fill('3');
    await first.getByLabel('Unit price (no VAT)').fill('33.33');
    await page.getByRole('button', { name: 'Add item' }).click();
    const second = page.locator('.inv-item').nth(1);
    await second.getByLabel('Description 2').fill('Carte');
    await second.getByLabel('Unit price (no VAT)').fill('10');
    await second.getByLabel('VAT %').selectOption('9');

    // When the totals are worked out
    const total = (name) => page.locator('.inv-totals > div').filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).getByRole('definition');

    // Then each VAT rate is rounded on its own base
    await expect(first.locator('.inv-item__sum strong')).toHaveText('99.99');
    await expect(total('Total without VAT')).toHaveText('109.99');
    await expect(total('VAT 21%')).toHaveText('21.00');
    await expect(total('VAT 9%')).toHaveText('0.90');
    await expect(total('Total')).toHaveText(/^131\.89 /);

    // When the PDF is downloaded
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const [text] = await pdfText(await readFile(await (await download).path()));

    // Then it lists the items and the same totals
    expect(text).toContain('Consultanță');
    expect(text).toContain('Carte');
    expect(text).toContain('109.99');
    expect(text).toContain('131.89');
  });
});
