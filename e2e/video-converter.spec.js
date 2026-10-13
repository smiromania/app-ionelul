import { fileURLToPath } from 'node:url';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const media = (name) => fileURLToPath(new URL(`./support/media/${name}`, import.meta.url));

const EBML = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const isMp4 = (bytes) => bytes.subarray(4, 8).toString('latin1') === 'ftyp';

/** Converts the loaded video with the button and returns the downloaded file. */
async function convertAndDownload(page) {
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download video' }).click({ timeout: 60_000 });
  const file = await download;
  return { name: file.suggestedFilename(), bytes: await downloaded(file) };
}

test.describe('Video converter', () => {
  test('moves an H.264 MP4 into MKV without re-encoding', async ({ page }) => {
    // Given an H.264 MP4 with AAC sound
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('h264.mp4'));
    await expect(page.getByRole('definition').filter({ hasText: 'H.264 (AVC)' })).toBeVisible();

    // When it is converted to MKV, keeping both codecs
    await page.getByLabel('Format', { exact: true }).selectOption('mkv');
    await expect(page.getByLabel('Video codec')).toHaveValue('copy');
    await expect(page.getByLabel('Audio codec')).toHaveValue('copy');
    await page.getByRole('button', { name: 'Convert', exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download video' }).click();
    const file = await download;
    const mkv = await downloaded(file);

    // Then it is a Matroska file named after the original, still H.264 and AAC
    expect(file.suggestedFilename()).toBe('h264.mkv');
    expect(mkv.subarray(0, 4)).toEqual(EBML);
    expect(mkv.includes('V_MPEG4/ISO/AVC')).toBe(true);
    expect(mkv.includes('A_AAC')).toBe(true);
  });

});
