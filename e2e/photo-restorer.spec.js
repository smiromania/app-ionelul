import { deflateSync } from 'node:zlib';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

/**
 * Stand in for the AI workers, whose models the offline runs cannot download:
 * "inpainting" paints the marked pixels white, "colourising" warms the photo
 * up (more red, less blue) and "face restoration" changes nothing.
 */
const FAKE_INPAINT = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'inpaint') return;
  const { rgba, mask } = data;
  for (let p = 0; p < mask.length; p++) if (mask[p]) rgba.set([255, 255, 255, 255], p * 4);
  self.postMessage({ type: 'result', id: data.id, rgba }, [rgba.buffer]);
});
`;
const FAKE_RESTORE = `
self.addEventListener('message', ({ data }) => {
  const rgba = data.rgba;
  if (data.type === 'colorize') for (let i = 0; i < rgba.length; i += 4) { rgba[i] = Math.min(255, rgba[i] + 60); rgba[i + 2] = Math.max(0, rgba[i + 2] - 60); }
  self.postMessage({ type: 'result', id: data.id, rgba }, [rgba.buffer]);
});
`;

/** A grey 320 × 240 PNG with a 2 px dark scratch down column 100. */
function scratchedPng() {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    let c = 0xffffffff;
    for (const b of out.subarray(4, 8 + data.length)) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
    return out;
  };
  const [width, height] = [320, 240];
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8); // 8-bit greyscale
  const row = Buffer.alloc(1 + width, 140);
  row[0] = 0;
  row[101] = row[102] = 20;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return {
    name: 'grandma.png',
    mimeType: 'image/png',
    buffer: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]),
  };
}

test.describe('Old photo restorer', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (/`inpaint`/.test(body)) await route.fulfill({ response, body: FAKE_INPAINT });
      else if (/`colorize`/.test(body)) await route.fulfill({ response, body: FAKE_RESTORE });
      else await route.fulfill({ response, body });
    });
  });

  test('repairs the scratch and colours a black-and-white photo', async ({ page }) => {
    // Given a scratched black-and-white photo
    await page.goto('/photo-restorer');
    await page.locator('input[type="file"]').first().setInputFiles(scratchedPng());

    // Then colourising is switched on by itself
    await expect(page.getByLabel('Colourise')).toBeChecked();

    // When it is restored
    await page.getByRole('button', { name: 'Restore photo' }).click();
    const save = page.getByRole('button', { name: 'Download restored photo' });
    await expect(save).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('No faces were found')).toBeVisible();

    // Then the scratch is filled and the photo has its colour
    const download = page.waitForEvent('download');
    await save.click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('grandma-restored.png');
    const pixels = await page.evaluate(async (base64) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
      return { size: [bitmap.width, bitmap.height], scratch: at(101, 120), plain: at(250, 120) };
    }, (await downloaded(file)).toString('base64'));
    expect(pixels.size).toEqual([320, 240]);
    // White from the fake fill, warmed by the fake colouring: no trace of the dark scratch.
    expect(pixels.scratch[1]).toBeGreaterThan(200);
    expect(pixels.plain).toEqual([200, 140, 80, 255]);
  });

  test.describe('on an iPhone', () => {
    test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });

    test('repairs only the scratch, without faces or colour', async ({ page }) => {
      // Given a scratched black-and-white photo opened on an iPhone
      await page.goto('/photo-restorer');
      await page.locator('input[type="file"]').first().setInputFiles(scratchedPng());

      // Then restoring faces and colourising are off and cannot be switched on
      for (const name of ['Restore faces', 'Colourise']) {
        await expect(page.getByLabel(name)).not.toBeChecked();
        await expect(page.getByLabel(name)).toBeDisabled();
      }
      await expect(page.getByText('so here only scratches and dust are repaired')).toBeVisible();

      // When it is restored
      await page.getByRole('button', { name: 'Restore photo' }).click();
      const save = page.getByRole('button', { name: 'Download restored photo' });
      await expect(save).toBeVisible({ timeout: 30_000 });

      // Then the scratch is filled and the photo stays grey
      const download = page.waitForEvent('download');
      await save.click();
      const pixels = await page.evaluate(async (base64) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
        return { scratch: at(101, 120), plain: at(250, 120) };
      }, (await downloaded(await download)).toString('base64'));
      expect(pixels.scratch[1]).toBeGreaterThan(200);
      expect(pixels.plain).toEqual([140, 140, 140, 255]);
    });
  });
});
