import { downloaded, imageInfo } from './support/images.js';
import { pngFile } from './support/files.js';
import { expect, test } from './fixtures.js';

test.describe('Watermark remover', () => {
  test('marks an area with the brush, undoes it, and saves the image at full size', async ({ page }) => {
    // Given a photo opened in the remover
    await page.goto('/watermark-remover');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(640, 480, [40, 90, 160], 'photo.png'));
    const remove = page.getByRole('button', { name: 'Remove marked area' });
    await expect(remove).toBeDisabled();

    // When a stroke is painted across it
    const stage = page.getByTestId('wmr-paint');
    const box = await stage.boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 10 });
    await page.mouse.up();

    // Then it can be removed, and undoing the mark leaves nothing to remove
    await expect(remove).toBeEnabled();
    await page.getByRole('button', { name: 'Undo mark' }).click();
    await expect(remove).toBeDisabled();

    // And the download keeps the format and size of the original
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download image' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('photo-clean.png');
    const info = await imageInfo(page, await downloaded(file));
    expect(info).toMatchObject({ type: 'png', width: 640, height: 480 });
  });
});
