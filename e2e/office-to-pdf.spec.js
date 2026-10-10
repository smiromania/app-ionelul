import { readFile } from 'node:fs/promises';
import { docxFile } from './support/office.js';
import { pdfText } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Office to PDF', () => {
  test('converts a Word document with diacritics and a table', async ({ page }) => {
    // Given a .docx with a title, Romanian text and a table
    await page.goto('/office-to-pdf');
    const docx = docxFile({
      title: 'Raport lunar',
      paragraphs: ['Știm că în octombrie s-au încheiat toate sarcinile.'],
      rows: [
        ['Lună', 'Total'],
        ['Octombrie', '1.250 lei'],
      ],
    });

    // When it is converted and downloaded
    await page.locator('input[type="file"]').first().setInputFiles(docx);
    await expect(page.getByText(/^1 pages?, /)).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const [text] = await pdfText(await readFile(await (await download).path()));

    // Then the PDF holds the text with its diacritics and the table cells
    expect(text).toContain('Raport lunar');
    expect(text).toContain('Știm că în octombrie s-au încheiat toate sarcinile.');
    for (const cell of ['Lună', 'Total', 'Octombrie', '1.250 lei']) expect(text).toContain(cell);
  });
});
