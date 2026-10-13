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
    expect(mkv.includes('A_OPUS')).toBe(false);
  });

  test('turns an H.265 MKV back into an H.264 MP4', async ({ page }) => {
    // Given an H.265 (HEVC) video in MKV
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('hevc.mkv'));
    await expect(page.getByRole('definition').filter({ hasText: 'H.265 (HEVC)' })).toBeVisible();

    // When it is converted to MP4 with H.264 video
    await page.getByLabel('Video codec').selectOption('avc');
    const { name, bytes } = await convertAndDownload(page);

    // Then the MP4 carries H.264 instead of H.265
    expect(name).toBe('hevc.mp4');
    expect(isMp4(bytes)).toBe(true);
    expect(bytes.includes('avc1')).toBe(true);
    expect(bytes.includes('hvc1') || bytes.includes('hev1')).toBe(false);
  });

  test('converts an MPEG-4 AVI the browser cannot read into a playable MP4', async ({ page }) => {
    // Given an AVI with MPEG-4 Part 2 video and MP3 sound
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('mpeg4.avi'));
    await expect(page.getByRole('definition').filter({ hasText: 'AVI' })).toBeVisible({ timeout: 60_000 });

    // When it is converted to MP4, which has no room for its video as it is
    await expect(page.getByLabel('Video codec')).toHaveValue('avc');
    await expect(page.getByText('needs the built-in converter')).toBeVisible();
    const { name, bytes } = await convertAndDownload(page);

    // Then the MP4 has H.264 video
    expect(name).toBe('mpeg4.mp4');
    expect(isMp4(bytes)).toBe(true);
    expect(bytes.includes('avc1')).toBe(true);
  });

  test('re-encodes an MP4 into a smaller-height VP9 WebM with Opus sound', async ({ page }) => {
    // Given an H.264 MP4 of 320 x 240
    await page.goto('/video-converter');
    await page.locator('input[type="file"]').setInputFiles(media('h264.mp4'));

    // When it is converted to WebM at 180p
    await page.getByLabel('Format', { exact: true }).selectOption('webm');
    await expect(page.getByLabel('Video codec')).toHaveValue('vp9');
    await expect(page.getByLabel('Audio codec')).toHaveValue('opus');
    await page.getByLabel('Resolution').selectOption('180');
    const { name, bytes } = await convertAndDownload(page);

    // Then the WebM has VP9 video and Opus sound
    expect(name).toBe('h264.webm');
    expect(bytes.subarray(0, 4)).toEqual(EBML);
    expect(bytes.includes('V_VP9')).toBe(true);
    expect(bytes.includes('A_OPUS')).toBe(true);
  });
});
