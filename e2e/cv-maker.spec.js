import { expect, test } from './fixtures.js';
import { downloaded } from './support/images.js';

test.describe('CV maker', () => {
  test('typesets the Academic template with projects and awards in Latin Modern', async ({ page }) => {
    test.setTimeout(180_000);
    // Given a CV with the Academic template, a project and an award
    await page.goto('/cv-maker');
    await page.getByText('Academic', { exact: true }).click();
    await page.getByLabel('Full name').fill('Jane Doe');
    await page.getByLabel('Project', { exact: true }).fill('Test framework');
    await page.getByLabel('Technologies').fill('Playwright');
    await page.getByLabel('Award or certificate').fill('1st Place: CTF');
    await page.getByLabel('Awarded by').fill('Electron');
    await page.getByLabel('Date', { exact: true }).fill('Apr 2025');

    // When the PDF is created and downloaded
    await page.getByRole('button', { name: 'Create PDF' }).click();
    const save = page.getByRole('button', { name: 'Download PDF' });
    await expect(save).toBeEnabled({ timeout: 150_000 });
    const download = page.waitForEvent('download');
    await save.click();
    const pdf = await downloaded(await download);

    // Then a one-page PDF is made from a source set in Latin Modern with its small caps, holding both new sections
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    await expect(page.getByTestId('cv-preview').getByRole('img')).toHaveCount(1);
    await page.getByRole('tab', { name: 'LaTeX source' }).click();
    const source = await page.getByLabel('main.tex').inputValue();
    expect(source).toContain('SmallCapsFont=lmromancaps10-regular.otf');
    expect(source).toContain('\\cvsection{Projects}');
    expect(source).toContain('\\textbf{Test framework} {\\itshape Playwright}');
    expect(source).toContain('\\cvsection{Awards \\& Certifications}');
    expect(source).toContain('\\textbf{1st Place: CTF}\\cvright{Electron}');
  });
});
