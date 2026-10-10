import { invoiceXml, spvZip, xmlFile } from './support/efactura.js';
import { expect, test } from './fixtures.js';

test.describe('e-Factura viewer', () => {
  test('shows a valid invoice readably and confirms its totals', async ({ page }) => {
    // Given an e-Factura XML whose totals add up
    await page.goto('/e-factura');

    // When it is opened
    await page.locator('input[type="file"]').first().setInputFiles(xmlFile('factura.xml', invoiceXml()));

    // Then parties, county name, line and totals are shown and the check passes
    await expect(page.getByText('Totals check out: lines, VAT and the amount due add up.')).toBeVisible();
    const view = page.locator('.inv-print');
    await expect(view).toContainText('Furnizor Test SRL');
    await expect(view).toContainText('Client Test SA');
    await expect(view).toContainText('Brașov');
    await expect(view.locator('.inv-table')).toContainText('Servicii mentenanță');
    await expect(page.locator('.inv-list__total')).toHaveText('121.00 RON');
  });

  test('reads the SPV zip without its signature and flags a wrong amount due', async ({ page }) => {
    // Given the ZIP from SPV whose amount due is one leu short
    await page.goto('/e-factura');
    const zip = spvZip('4251234567.zip', invoiceXml({ number: 'FCT-0002', payable: 120 }));

    // When it is opened
    await page.locator('input[type="file"]').first().setInputFiles(zip);

    // Then only the invoice is listed and the wrong total is named
    await expect(page.locator('.inv-list > li')).toHaveCount(1);
    await expect(page.locator('.inv-list__title')).toHaveText('FCT-0002');
    const issues = page.getByRole('alert');
    await expect(issues).toContainText("Some totals don't add up:");
    await expect(issues.locator('li')).toHaveText(['Amount due: 120.00 ≠ 121.00']);
  });
});
