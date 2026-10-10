import { expect, test } from './fixtures.js';

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test.describe('UUID generator', () => {
  test('makes time-ordered v7 UUIDs that the checker reads back', async ({ page }) => {
    // Given the generator set to version 7
    await page.goto('/uuid-generator');
    const before = Date.now();
    await page.getByRole('tab', { name: 'v7 by time' }).click();

    // When the list is generated and its first UUID is checked
    await expect(page.getByLabel('UUIDs')).toHaveValue(/^[0-9a-f-]{14}7/);
    const list = (await page.getByLabel('UUIDs').inputValue()).split('\n');
    await page.getByLabel('Paste a UUID').fill(list[0]);

    // Then every UUID is a valid v7 and the checker dates it to now
    expect(list).toHaveLength(5);
    for (const uuid of list) expect(uuid).toMatch(V7);
    const checked = page.locator('.rx-groups');
    await expect(checked.locator('li').filter({ hasText: 'Version' }).locator('code')).toHaveText('7');
    await expect(checked.locator('li').filter({ hasText: 'Variant' }).locator('code')).toHaveText('RFC 9562 (standard)');
    const created = Date.parse(await checked.locator('li').filter({ hasText: 'Created at' }).locator('code').innerText());
    expect(created).toBeGreaterThanOrEqual(before - 1000);
    expect(created).toBeLessThanOrEqual(Date.now());
  });
});
