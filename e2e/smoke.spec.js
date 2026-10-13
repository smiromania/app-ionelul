import { tools } from '../src/data/tools.js';
import en from '../src/i18n/locales/en.js';
import { expect, test } from './fixtures.js';

for (const tool of tools.filter((item) => item.version)) {
  test(`${tool.id} loads without errors`, async ({ page }) => {
    // Given the English page of a live tool
    const response = await page.goto(tool.path);

    // When it finishes loading
    await page.waitForLoadState('networkidle');

    // Then it is served and shows its own title
    expect(response.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(en.tools[tool.id].name);
  });
}
