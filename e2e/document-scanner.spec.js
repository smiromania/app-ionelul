import { expect, test } from './fixtures.js';
import { downloaded, imageInfo, near } from './support/images.js';

/** Corners of the page in the photo, as fractions of its width and height. */
const PAGE = [
  [0.22, 0.12],
  [0.84, 0.18],
  [0.76, 0.9],
  [0.12, 0.83],
];

/** A phone-like photo of a white page with text on a pale grey table: little contrast, a soft shadow and noise. */
async function pagePhoto(page) {
  const base64 = await page.evaluate(async (corners) => {
    const w = 900;
    const h = 1200;
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d9d9d6';
    ctx.fillRect(0, 0, w, h);
    const q = corners.map(([x, y]) => [x * w, y * h]);
    const at = (u, v) => {
      const top = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u];
      const bottom = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u];
      return [top[0] + (bottom[0] - top[0]) * v, top[1] + (bottom[1] - top[1]) * v];
    };
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 25;
    ctx.shadowOffsetX = 8;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#f7f6f1';
    ctx.beginPath();
    q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#222';
    for (let v = 0.12; v < 0.9; v += 0.03) {
      for (let u = 0.1; u < 0.85; u += 0.09) {
        const corners = [at(u, v), at(u + 0.07, v), at(u + 0.07, v + 0.012), at(u, v + 0.012)];
        ctx.beginPath();
        corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.fill();
      }
    }
    const image = ctx.getImageData(0, 0, w, h);
    let seed = 7;
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const n = (seed / 2147483647 - 0.5) * 14;
      image.data[i] += n;
      image.data[i + 1] += n;
      image.data[i + 2] += n;
    }
    ctx.putImageData(image, 0, 0);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }, PAGE);
  return { name: 'page.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') };
}

test.describe('Document scanner', () => {
  test('finds the corners of a pale page on a pale table', async ({ page }) => {
    // Given a photo of a white page on a light grey table
    await page.goto('/document-scanner');
    await page.locator('input[type="file"]').first().setInputFiles(await pagePhoto(page));

    // Then the page is found, each corner handle within 2% of the page's real corner
    await expect(page.getByText('Check that the corners sit on the page edges')).toBeVisible();
    const labels = ['Top-left corner', 'Top-right corner', 'Bottom-right corner', 'Bottom-left corner'];
    for (const [index, label] of labels.entries()) {
      const style = await page.getByRole('button', { name: label }).getAttribute('style');
      const [x, y] = [...style.matchAll(/([\d.]+)%/g)].map((match) => Number(match[1]) / 100);
      expect(Math.hypot(x - PAGE[index][0], y - PAGE[index][1])).toBeLessThan(0.02);
    }
  });

  test('offers to adjust the corners straight from the page preview', async ({ page }) => {
    // Given a scanned page whose crop was applied
    await page.goto('/document-scanner');
    await page.locator('input[type="file"]').first().setInputFiles(await pagePhoto(page));
    await page.getByRole('button', { name: 'Apply crop' }).click();

    // When the labelled button on the preview is pressed
    await page.locator('.scan-result').getByRole('button', { name: 'Adjust corners' }).click();

    // Then the corner editor opens again
    await expect(page.getByRole('button', { name: 'Top-left corner' })).toBeVisible();
  });

  test('fits the scan on an A4 sheet without cropping it', async ({ page }) => {
    // Given a scanned page, narrower than A4, saved as a 200 DPI PNG
    await page.goto('/document-scanner');
    await page.locator('input[type="file"]').first().setInputFiles(await pagePhoto(page));
    await page.getByRole('button', { name: 'Apply crop' }).click();
    await page.getByLabel('Format').selectOption('png');

    // When the scan is fitted to A4 and downloaded
    const fit = page.getByRole('button', { name: 'Fit to A4 (no cropping)' });
    await fit.click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    const image = await imageInfo(page, await downloaded(await download));

    // Then the image is a full A4 sheet with blank paper beside the whole page
    await expect(fit).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Page size')).toHaveValue('a4');
    expect(image).toMatchObject({ type: 'png', width: 1654, height: 2338 });
    expect(near(image.corner, [255, 255, 255, 255])).toBe(true);
  });
});
