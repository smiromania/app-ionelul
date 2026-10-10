import { expect, test } from './fixtures.js';

test.describe('Text diff', () => {
  test('counts changed lines and treats case-only edits as identical when asked', async ({ page }) => {
    // Given two versions of a text
    await page.goto('/text-diff');
    await page.getByLabel('Original', { exact: true }).fill('Ana are mere.\nIon are pere.\nFinal.');
    await page.getByLabel('Changed', { exact: true }).fill('Ana are mere.\nIon are prune.\nFinal.\nExtra.');

    // When they are compared by lines
    // Then one line is removed, two are added, and the changed word is marked
    await expect(page.locator('.diff-count--add')).toHaveText('+2');
    await expect(page.locator('.diff-count--del')).toHaveText('−1');
    await expect(page.locator('mark.diff-del')).toHaveText('pere');
    await expect(page.locator('mark.diff-ins')).toHaveText('prune');

    // When the change is only upper/lower case and case is ignored
    await page.getByLabel('Changed', { exact: true }).fill('ANA ARE MERE.\nIon are pere.\nFinal.');
    await page.getByLabel('Ignore upper/lower case').check();

    // Then the texts count as identical
    await expect(page.getByText('The texts are identical.')).toBeVisible();
  });
});
