import { expect, test } from './fixtures.js';

const text = (name, content) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });

test.describe('File checksum', () => {
  test('verifies a file against an .sfv list', async ({ page }) => {
    // Given CRC32 is on and an SFV list names the file
    await page.goto('/file-checksum');
    await page.getByRole('checkbox', { name: 'CRC32' }).check();
    const files = [text('hello.txt', 'hello'), text('release.sfv', '; made by a tool\nhello.txt 3610A686\n')];

    // When the file and the list are dropped together
    await page.locator('input[type="file"]').first().setInputFiles(files);

    // Then the list is read and the CRC32 row matches it
    await expect(page.getByText('Checksum list loaded: 1 file name(s) to check against.')).toBeVisible();
    const crc = page.locator('.ck-row').filter({ hasText: 'CRC32' });
    await expect(crc.locator('code')).toHaveText('3610a686');
    await expect(crc.getByText('Matches the checksum list')).toBeAttached();
  });
});
