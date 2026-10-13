import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures.js';

test.describe('Deadline calculator', () => {
  test('counts a civil appeal in clear days and skips Orthodox Easter', async ({ page }) => {
    // Given a judgment served on 10 March 2026
    await page.goto('/deadline-calculator');
    await page.getByLabel('Rules').selectOption('ro-civil');
    await page.getByLabel('Common terms').selectOption('appealCivil');
    await page.getByLabel('Day the term runs from').fill('2026-03-10');

    // Then 30 clear days end on Friday 10 April, Orthodox Good Friday, and move past Easter Monday
    const result = page.locator('.dl-result');
    await expect(result.locator('.dl-result__date')).toContainText('April 14, 2026');
    await expect(result).toContainText('April 10, 2026 is a public holiday');

    // When it is added to the calendar
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Add to calendar (.ics)' }).click();
    const ics = await readFile(await (await download).path(), 'utf8');

    // Then it is an all-day event on that day
    expect(ics).toContain('DTSTART;VALUE=DATE:20260414');
    expect(ics).toContain('Appeal');
  });

  test('counts preventive measures with both ends included and no extension', async ({ page }) => {
    await page.goto('/deadline-calculator');
    await page.getByLabel('Rules').selectOption('ro-custody');
    await page.getByLabel('Common terms').selectOption('arrest');
    await page.getByLabel('Day the term runs from').fill('2026-03-01');

    await expect(page.locator('.dl-result__date')).toContainText('March 30, 2026');
  });

  test('moves an EU time limit past Christmas in the chosen country', async ({ page }) => {
    // Given two days from 23 December under Regulation 1182/71, with German holidays
    await page.goto('/deadline-calculator');
    await page.getByLabel('Rules').selectOption('eu');
    await page.getByLabel('Public holidays of').selectOption('DE');
    await page.getByLabel('Day the term runs from').fill('2026-12-23');
    await page.getByLabel('Length').fill('2');

    // Then 25 and 26 December and the Sunday are skipped
    await expect(page.locator('.dl-result__date')).toContainText('December 28, 2026');

    // When the 28th is also a day off
    await page.getByLabel('Another day off').fill('2026-12-28');
    await page.getByRole('button', { name: 'Add day off' }).click();

    // Then the term moves once more
    await expect(page.locator('.dl-result__date')).toContainText('December 29, 2026');
  });

  test('counts clear days backwards from a hearing', async ({ page }) => {
    await page.goto('/deadline-calculator');
    await page.getByLabel('Rules').selectOption('ro-civil');
    await page.getByText('Before a date', { exact: true }).click();
    await page.getByLabel('Date of the hearing').fill('2026-06-15');
    await page.getByLabel('Length').fill('5');

    await expect(page.locator('.dl-result__date')).toContainText('June 9, 2026');
  });
});
