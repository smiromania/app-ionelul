import { expect, test } from './fixtures.js';

/** Replaces the program in the CodeMirror editor. */
async function writeCode(page, code) {
  await page.getByRole('textbox', { name: 'Code' }).fill(code);
}

test.describe('Online IDE', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/online-ide');
    await expect(page.getByRole('button', { name: 'Run' })).toBeEnabled();
  });

  test('runs JavaScript that reads its input', async ({ page }) => {
    // Given a JavaScript program that reads two lines of input
    await page.getByRole('combobox', { name: 'Language' }).selectOption('javascript');
    await writeCode(page, 'const a = Number(readline());\nconst b = Number(readline());\nconsole.log("sum", a + b, { a, b });');
    await page.getByLabel('Input (stdin)').fill('2\n40');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then it prints the sum and the formatted object
    await expect(page.getByRole('status')).toHaveText(/Finished in/);
    await expect(page.getByRole('log')).toHaveText('sum 42 { a: 2, b: 40 }');
  });
});
