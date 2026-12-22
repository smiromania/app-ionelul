import { pngFile } from './support/files.js';
import { downloaded, imageInfo } from './support/images.js';
import { fakeWorkers } from './support/workers.js';
import { expect, test } from './fixtures.js';

/** A "segmenter" that finds a subject in the middle third of every photo. */
const FAKE_SEGMENTER = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'segment') return;
  const { width, height } = data.image;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) mask.fill(255, y * width + Math.round(width / 3), y * width + Math.round((width * 2) / 3));
  self.postMessage({ type: 'result', id: data.id, width, height, mask });
});
`;
/** The share of pure green pixels (the text) inside and outside the subject. */
const greenShare = (page) =>
  page.locator('.pe-canvas').evaluate((canvas) => {
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    const found = { subject: 0, background: 0 };
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 1] < 200 || data[i] > 60) continue;
      const x = ((i / 4) % width) / width;
      if (x > 0.36 && x < 0.64) found.subject++;
      else if (x < 0.31 || x > 0.69) found.background++;
    }
    return found;
  });

async function open(page) {
  await fakeWorkers(page, { segment: FAKE_SEGMENTER });
  await page.goto('/text-behind-image');
  await page.locator('input[type="file"]').setInputFiles(pngFile(600, 400, [90, 40, 40], 'photo.png'));
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('MMMMMMMM');
  await page.getByLabel('Size', { exact: true }).fill('30');
  await page.locator('#tbi-color').fill('#00ff00');
}

test.describe('Text behind subject', () => {
  test('hides the text behind the subject and shows it on the background', async ({ page }) => {
    // Given a photo whose subject fills the middle, When a wide text is written
    await open(page);

    // Then the text shows beside the subject and never on it
    await expect.poll(async () => (await greenShare(page)).background).toBeGreaterThan(500);
    expect((await greenShare(page)).subject).toBe(0);
  });

  test('can bring the text in front', async ({ page }) => {
    // Given a text behind the subject
    await open(page);
    await expect.poll(async () => (await greenShare(page)).background).toBeGreaterThan(500);

    // When it is moved in front
    await page.getByLabel('Behind the subject').uncheck();

    // Then it covers the subject too
    await expect.poll(async () => (await greenShare(page)).subject).toBeGreaterThan(500);
  });

  test('downloads the photo at full size, and the subject on its own', async ({ page }) => {
    // Given a photo with text
    await open(page);

    // When both files are downloaded
    let download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const photo = await download;
    download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Subject only (PNG)' }).click();
    const subject = await download;

    // Then they have the photo's size
    expect(photo.suggestedFilename()).toBe('photo-text.png');
    expect(subject.suggestedFilename()).toBe('photo-subject.png');
    expect(await imageInfo(page, await downloaded(photo))).toMatchObject({ width: 600, height: 400 });
    expect(await imageInfo(page, await downloaded(subject))).toMatchObject({ width: 600, height: 400 });
  });

  test('adds, duplicates and deletes texts', async ({ page }) => {
    // Given a photo with one text
    await open(page);
    const texts = page.getByRole('group', { name: 'Captions' }).locator('.cc-btn');
    await expect(texts).toHaveCount(1);

    // When one is duplicated, another added, and that one deleted
    await page.getByRole('button', { name: 'Duplicate' }).click();
    await expect(texts).toHaveCount(2);
    await page.getByRole('button', { name: 'Add text' }).click();
    await expect(texts).toHaveCount(3);
    await page.getByRole('button', { name: 'Delete' }).click();

    // Then the first two are left
    await expect(texts).toHaveText(['MMMMMMMM', 'MMMMMMMM']);
  });
});
