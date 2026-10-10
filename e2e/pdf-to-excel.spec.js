import { readFile } from 'node:fs/promises';
import { tablePdf } from './support/files.js';
import { expect, test } from './fixtures.js';

const ROWS = [
  ['Product', 'Qty', 'Price'],
  ['Paper', '10', '1,250.50'],
  ['Toner', '2', '89.90'],
  ['Folder', '25', '3.75'],
];

test.describe('PDF to Excel', () => {
  test('finds a column table and exports it with numbers recognised', async ({ page }) => {
    // Given a PDF price list laid out in columns
    await page.goto('/pdf-to-excel');

    // When it is opened with decimal points
    await page.locator('input[type="file"]').first().setInputFiles(await tablePdf(ROWS));
    await page.getByLabel('Numbers').selectOption('dot');

    // Then the preview has the table with numeric cells
    const rows = page.locator('.px-table tr');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0).locator('td')).toHaveText(['Product', 'Qty', 'Price']);
    await expect(rows.nth(1).locator('td.px-num')).toHaveCount(2);

    // When the sheet is saved as CSV
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download this sheet as CSV' }).click();
    const csv = (await readFile(await (await download).path(), 'utf8')).replace(/^\uFEFF/, '').trim().split(/\r?\n/);

    // Then the numbers are plain values
    expect(csv).toEqual(['Product,Qty,Price', 'Paper,10,1250.5', 'Toner,2,89.9', 'Folder,25,3.75']);
  });
});
