import { gunzipSync, strToU8, unzipSync, zipSync } from 'fflate';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const text = (name, body) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(body) });
const LONG = 'compress me '.repeat(500);

test.describe('File compressor', () => {
  test('packs several files into one ZIP that opens with every file intact', async ({ page }) => {
    // Given two text files added to the compressor
    await page.goto('/file-compressor');
    await page.locator('input[type="file"]').setInputFiles([text('a.txt', LONG), text('b.txt', 'second file')]);
    await expect(page.getByText('2 files · ')).toBeVisible();

    // When they are compressed at maximum into a ZIP
    await page.getByRole('radio', { name: 'Maximum' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Compress and download' }).click();
    const file = await download;
    const entries = unzipSync(await downloaded(file));

    // Then the ZIP holds both files unchanged and the saving is shown
    expect(file.suggestedFilename()).toBe('archive.zip');
    expect(Buffer.from(entries['a.txt']).toString()).toBe(LONG);
    expect(Buffer.from(entries['b.txt']).toString()).toBe('second file');
    await expect(page.getByRole('status').filter({ hasText: /\d+% smaller\./ })).toBeVisible();
  });

  test('compresses one file with GZIP and refuses GZIP for several', async ({ page }) => {
    // Given one text file and the GZIP format
    await page.goto('/file-compressor');
    await page.locator('input[type="file"]').setInputFiles([text('notes.txt', LONG)]);
    await page.getByLabel('Archive format').selectOption('gzip');

    // When it is compressed, then a second file is added
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Compress and download' }).click();
    const file = await download;
    const restored = gunzipSync(await downloaded(file));
    await page.locator('input[type="file"]').setInputFiles([text('more.txt', 'x')]);

    // Then the .gz unpacks to the original and GZIP is blocked for two files
    expect(file.suggestedFilename()).toBe('notes.txt.gz');
    expect(Buffer.from(restored).toString()).toBe(LONG);
    await expect(page.getByText('GZIP holds a single file. Choose ZIP for several.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compress and download' })).toBeDisabled();
  });

  test('opens a ZIP, lists its files and saves one of them', async ({ page }) => {
    // Given a ZIP with a file in a folder
    const zip = zipSync({ 'docs/readme.txt': strToU8('hello from the zip'), 'docs/': new Uint8Array(), 'data.csv': strToU8('a,b\n1,2\n') });
    await page.goto('/file-compressor');
    await page.getByRole('tab', { name: 'Extract' }).click();

    // When it is opened and its readme is downloaded
    await page.locator('input[type="file"]').setInputFiles({ name: 'bundle.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
    const row = page.locator('.ck-files li').filter({ hasText: 'docs/readme.txt' });
    const download = page.waitForEvent('download');
    await row.getByRole('button', { name: 'Download' }).click();
    const file = await download;

    // Then both files are listed, folders left out, and the readme comes back intact
    await expect(page.getByRole('status').filter({ hasText: 'bundle.zip: 2 files' })).toBeVisible();
    expect(file.suggestedFilename()).toBe('readme.txt');
    expect((await downloaded(file)).toString()).toBe('hello from the zip');
  });

  test('says so when the file is not an archive', async ({ page }) => {
    // Given the Extract mode
    await page.goto('/file-compressor');
    await page.getByRole('tab', { name: 'Extract' }).click();

    // When a plain text file is opened as an archive
    await page.locator('input[type="file"]').setInputFiles(text('fake.zip', 'not an archive'));

    // Then an error explains it is not a ZIP or GZIP
    await expect(page.getByRole('alert')).toHaveText('This is not a ZIP or GZIP archive, or it is damaged.');
  });
});
