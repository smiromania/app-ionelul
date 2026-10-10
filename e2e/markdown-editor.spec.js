import { expect, test } from './fixtures.js';

test.describe('Markdown editor', () => {
  test('bulleted list at the very start keeps the lines as they are', async ({ page }) => {
    // Given text that starts with a blank line and the cursor at position 0
    await page.goto('/markdown-editor');
    const editor = page.getByLabel('Markdown text');
    await editor.fill('\nShopping');
    await editor.evaluate((area) => area.setSelectionRange(0, 0));

    // When the bulleted list button is pressed
    await page.getByTitle('Bulleted list').click();

    // Then only the first line gets the marker and no line is duplicated
    await expect(editor).toHaveValue('- \nShopping');
  });
});
