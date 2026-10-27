import { downloaded, imageInfo, near } from './support/images.js';
import { pngFile } from './support/files.js';
import { expect, test } from './fixtures.js';

/**
 * Stand in for the AI workers, whose models the offline runs cannot download:
 * "SAM" selects a square around each clicked point (a fifth of the image wide),
 * and "inpainting" paints the selected pixels white.
 */
const FAKE_SAM = `
let size = null;
self.addEventListener('message', ({ data }) => {
  if (data.type === 'embed') {
    size = { width: data.width, height: data.height };
    self.postMessage({ type: 'result', id: data.id });
  } else if (data.type === 'decode') {
    const { width, height } = size;
    const mask = new Uint8Array(width * height);
    const half = Math.round(width / 10);
    for (const p of data.points.filter((point) => point.label === 1)) {
      const cx = Math.round(p.x * width);
      const cy = Math.round(p.y * height);
      for (let y = Math.max(0, cy - half); y < Math.min(height, cy + half); y++)
        for (let x = Math.max(0, cx - half); x < Math.min(width, cx + half); x++) mask[y * width + x] = 1;
    }
    self.postMessage({ type: 'result', id: data.id, width, height, mask }, [mask.buffer]);
  }
});
`;
const FAKE_INPAINT = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'inpaint') return;
  const { rgba, mask } = data;
  for (let p = 0; p < mask.length; p++) if (mask[p]) rgba.set([255, 255, 255, 255], p * 4);
  self.postMessage({ type: 'result', id: data.id, rgba }, [rgba.buffer]);
});
`;

test.describe('Object eraser', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (/`embed`/.test(body) && /`decode`/.test(body)) await route.fulfill({ response, body: FAKE_SAM });
      else if (/`inpaint`/.test(body)) await route.fulfill({ response, body: FAKE_INPAINT });
      else await route.fulfill({ response, body });
    });
  });

  test('erases the clicked object and saves the image at full size', async ({ page }) => {
    // Given a photo opened in the eraser
    await page.goto('/object-eraser');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(640, 480, [40, 90, 160], 'street.png'));
    const erase = page.getByRole('button', { name: 'Erase selected' });
    await expect(erase).toBeDisabled();

    // When its centre is clicked
    const stage = page.getByTestId('oer-stage');
    const clickCentre = async () => {
      const box = await stage.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    await clickCentre();

    // Then one object is selected, and undoing it leaves nothing to erase
    await expect(page.getByText('Objects selected: 1.')).toBeVisible();
    await page.getByRole('button', { name: 'Undo last object' }).click();
    await expect(erase).toBeDisabled();

    // When it is selected again and erased
    await clickCentre();
    await expect(erase).toBeEnabled();
    await erase.click();
    await expect(page.getByRole('button', { name: 'Undo last erase' })).toBeEnabled();

    // Then the download has the centre filled and the rest untouched, at the original size
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download image' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('street-erased.png');
    const info = await imageInfo(page, await downloaded(file));
    expect(info).toMatchObject({ type: 'png', width: 640, height: 480 });
    expect(near(info.center, [255, 255, 255, 255])).toBe(true);
    expect(near(info.corner, [40, 90, 160, 255])).toBe(true);
  });

  test('cuts the selection to transparency and saves a PNG', async ({ page }) => {
    // Given a photo opened in the eraser with the Transparent mode chosen
    await page.goto('/object-eraser');
    await page.locator('input[type="file"]').first().setInputFiles(pngFile(640, 480, [40, 90, 160], 'street.png'));
    await page.getByText('Transparent', { exact: true }).click();

    // When its centre is selected and erased
    const stage = page.getByTestId('oer-stage');
    const box = await stage.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const erase = page.getByRole('button', { name: 'Erase selected' });
    await expect(erase).toBeEnabled();
    await erase.click();
    await expect(page.getByRole('button', { name: 'Undo last erase' })).toBeEnabled();

    // Then the download is a PNG with a transparent centre and the rest untouched
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download image' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('street-erased.png');
    const info = await imageInfo(page, await downloaded(file));
    expect(info).toMatchObject({ type: 'png', width: 640, height: 480 });
    expect(info.center[3]).toBe(0);
    expect(near(info.corner, [40, 90, 160, 255])).toBe(true);
  });
});
