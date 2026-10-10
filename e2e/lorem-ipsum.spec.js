import { expect, test } from './fixtures.js';

test.describe('Lorem ipsum', () => {
  test('makes HTML paragraphs that open with the classic sentence', async ({ page }) => {
    // Given two paragraphs with the classic opening
    await page.goto('/lorem-ipsum');
    await page.getByRole('tab', { name: 'Paragraphs' }).click();
    await page.getByLabel('How many').fill('2');

    // When the paragraphs are wrapped in <p> tags
    await page.getByLabel('Wrap paragraphs in <p> tags').check();

    // Then there are exactly two paragraphs and the first starts with "Lorem ipsum"
    const paragraphs = (await page.getByLabel('Placeholder text').inputValue()).split('\n');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toMatch(/^<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit\. [A-Z][^<]+\.<\/p>$/);
    expect(paragraphs[1]).toMatch(/^<p>[A-Z][^<]+\.<\/p>$/);
  });
});
