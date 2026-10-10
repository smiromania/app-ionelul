import { pngFile } from './support/files.js';
import { downloaded, imageInfo } from './support/images.js';
import { expect, test } from './fixtures.js';

/** Frame count, per-frame delay (ms) and looping of a GIF, from its blocks. */
function gifSummary(gif) {
  const delays = [];
  for (let i = 0; i < gif.length - 5; i++) if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 0x04) delays.push(gif.readUInt16LE(i + 4) * 10);
  return { delays, loops: gif.includes('NETSCAPE2.0') };
}

test.describe('GIF maker', () => {
  test('animates three pictures at the chosen size and speed', async ({ page }) => {
    // Given three coloured pictures
    await page.goto('/gif-maker');
    const frames = [pngFile(300, 300, [220, 30, 30], '1.png'), pngFile(300, 300, [30, 180, 60], '2.png'), pngFile(300, 300, [30, 60, 220], '3.png')];
    await page.locator('input[type="file"]').first().setInputFiles(frames);

    // When a 240 px looping GIF at 200 ms per frame is created and downloaded
    await page.getByLabel('Width').fill('240');
    await page.getByLabel('Time per frame').fill('200');
    await page.getByRole('button', { name: 'Create GIF' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const gif = await downloaded(await download);

    // Then it has three 200 ms frames, loops, and is 240 px square
    expect(gif.subarray(0, 6).toString('latin1')).toBe('GIF89a');
    expect(gifSummary(gif)).toEqual({ delays: [200, 200, 200], loops: true });
    expect(await imageInfo(page, gif)).toMatchObject({ width: 240, height: 240 });
  });

  test('makes a full-width GIF from 24 MP phone photos', async ({ page }) => {
    // Given two 24 MP photos, the size an iPhone 15 takes
    await page.goto('/gif-maker');
    await page.locator('input[type="file"]').first().setInputFiles([pngFile(5712, 4284, [220, 30, 30], '1.png'), pngFile(5712, 4284, [30, 60, 220], '2.png')]);

    // When the widest GIF is created
    await page.getByLabel('Width').fill('1080');
    await page.getByRole('button', { name: 'Create GIF' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const gif = await downloaded(await download);

    // Then the frames keep the full 1080 px width and the photos' proportions
    expect(gifSummary(gif).delays).toHaveLength(2);
    expect(await imageInfo(page, gif)).toMatchObject({ width: 1080, height: 810 });
  });
});
