import { readFileSync } from 'node:fs';
import gifenc from 'gifenc';
import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

const video = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: readFileSync(new URL('./support/media/tiny.mp4', import.meta.url)) };

/** An animated GIF whose frames are the given greys, each shown for `ms`. */
function gif(greys, ms) {
  const encoder = gifenc.GIFEncoder();
  for (const grey of greys) encoder.writeFrame(new Uint8Array(32 * 32), 32, 32, { palette: [[grey, grey, grey], [255, 0, 0]], delay: ms });
  encoder.finish();
  return { name: 'greys.gif', mimeType: 'image/gif', buffer: Buffer.from(encoder.bytes()) };
}
async function open(page, tab) {
  await page.goto('/codec-lab');
  await page.getByRole('tab', { name: tab }).click();
}
async function saved(page, name) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  return downloaded(await download);
}
const fact = (page, list, name) => page.getByTestId(list).locator('div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
const pixels = (canvas) =>
  canvas.evaluate((el) => {
    const { data } = el.getContext('2d').getImageData(0, 0, el.width, el.height);
    let coloured = 0;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) coloured++;
      sum += data[i] + data[i + 1] + data[i + 2];
    }
    return { coloured, first: data[0], mean: sum / (data.length / 4) / 3 };
  });
/** Encodes one second of the test picture with VP8 and VP9 at four bitrates. */
async function compare(page) {
  await open(page, 'Compare codecs');
  await page.getByLabel('Shorter side').selectOption('180');
  await page.getByLabel('Length').fill('1');
  for (const name of ['H.264 / AVC', 'AV1']) await page.getByLabel(name).uncheck();
  await page.getByLabel('VP8').check();
  await page.getByLabel('250 kb/s').check();
  await page.getByLabel('4000 kb/s').uncheck();
  await page.getByRole('button', { name: 'Run the test (8)' }).click();
  await expect(page.getByRole('button', { name: 'Results (JSON)' })).toBeEnabled({ timeout: 25_000 });
}

test.describe('Codec lab', () => {
  test('lists what the browser can decode and encode', async ({ page }) => {
    // Given the page, When the browser has answered
    await page.goto('/codec-lab');
    const support = page.getByTestId('codec-support');

    // Then the free codecs work in both directions
    const vp9 = support.getByRole('table').first().getByRole('row', { name: /^VP9/ });
    await expect(vp9.getByRole('cell')).toHaveText(Array(6).fill(/HW|SW/));
    await expect(support.getByRole('row', { name: 'Opus Yes Yes' })).toBeVisible();
    await expect(support.getByRole('row', { name: 'VideoEncoder Yes' })).toBeVisible();

    // And the list can be saved
    expect((await saved(page, 'Results (CSV)')).toString('utf8')).toMatch(/"video","vp9","vp09\.00\.40\.08","720p","[^"]*SW"/);
  });

  test('shows a video frame by frame, with its planes', async ({ page }) => {
    // Given an open video
    await open(page, 'Inspect a file');
    await page.locator('input[type="file"]').setInputFiles(video);
    await expect(fact(page, 'codec-summary', 'Codec')).toHaveText(/^(avc1|vp09|vp8|av01)/);
    const frames = Number((await fact(page, 'codec-summary', 'Frames').innerText()).split(' ')[0]);
    await expect(page.getByText(`Frame 1 of ${frames}`).first()).toBeVisible();

    // When the second frame and its brightness are opened
    await page.getByRole('button', { name: 'Next frame' }).click();
    await page.getByRole('button', { name: 'Brightness (Y)' }).click();

    // Then the frame is decoded and drawn in grey
    const canvas = page.getByRole('img', { name: `Frame 2 of ${frames}` });
    await expect(fact(page, 'codec-frame', 'Pixel format')).not.toHaveText('–');
    await expect.poll(async () => (await pixels(canvas)).coloured).toBe(0);

    // And the list of frames has a line for each, starting with a keyframe
    const lines = (await saved(page, 'Results (CSV)')).toString('utf8').trim().split('\n');
    expect(lines).toHaveLength(frames + 1);
    expect(lines[1]).toMatch(/^1,key,0\.000000,/);
  });

  test('measures the decoding speed', async ({ page }) => {
    // Given an open video
    await open(page, 'Inspect a file');
    await page.locator('input[type="file"]').setInputFiles(video);

    // When the speed is measured
    await page.getByRole('button', { name: 'Measure', exact: true }).click();

    // Then the software decoder has a result
    await expect(fact(page, 'codec-speed', 'Software')).toHaveText(/^[\d,]+ frames\/s, [\d,.]+× real time$/);
  });

  test('opens an animated picture frame by frame', async ({ page }) => {
    // Given a GIF of three greys, 200 ms each
    await open(page, 'Inspect a file');
    await page.locator('input[type="file"]').setInputFiles(gif([40, 120, 200], 200));
    await expect(fact(page, 'codec-summary', 'Frames')).toHaveText('3 (5.00/s)');

    // When the last frame is opened
    await page.getByLabel('Frame', { exact: true }).fill('2');

    // Then it shows the last grey
    await expect.poll(async () => (await pixels(page.getByRole('img', { name: 'Frame 3 of 3' }))).first).toBe(200);
    await expect(fact(page, 'codec-frame', 'Time')).toHaveText('0.400 s');
  });

  test('compares codecs by size, quality and speed', async ({ page }) => {
    // Given two codecs encoded at four bitrates
    await compare(page);

    // When the results are saved
    const report = JSON.parse((await saved(page, 'Results (JSON)')).toString('utf8'));

    // Then more bits give more quality, for both codecs
    expect(report.clip).toMatchObject({ width: 320, height: 180, fps: 30, frames: 30 });
    for (const family of ['vp8', 'vp9']) {
      const runs = report.results.filter((run) => run.family === family);
      expect(runs.map((run) => run.kbps)).toEqual([250, 500, 1000, 2000]);
      expect(runs.every((run) => run.frames === 30 && run.keyframes >= 1 && run.encodeFps > 0 && run.decodeFps > 0)).toBe(true);
      expect(runs.at(-1).psnr).toBeGreaterThan(runs[0].psnr + 3);
      expect(runs.at(-1).bytes).toBeGreaterThan(runs[0].bytes);
      expect(runs.at(-1).ssim).toBeLessThanOrEqual(1);
    }

    // And the page sums them up in a chart and a BD-rate
    await expect(page.getByRole('img', { name: 'Quality by bitrate' }).locator('polyline')).toHaveCount(2);
    await expect(fact(page, 'codec-bd', 'VP9')).toHaveText(/^[+-]?[\d.]+%$/);
  });

  test('shows where a codec changed the picture, and saves the encoded video', async ({ page }) => {
    // Given the encoded test picture
    await compare(page);
    const look = page.getByTestId('codec-look');
    await page.getByLabel('Show only the differences').check();
    await expect.poll(async () => (await pixels(look)).mean).toBeGreaterThan(1);

    // When the original is compared with itself
    await page.getByLabel('Right', { exact: true }).selectOption('original');

    // Then no difference is left
    await expect.poll(async () => (await pixels(look)).mean).toBe(0);

    // And each encoded video can be saved
    const file = await saved(page, 'Download VP9, 500 kb/s');
    expect(file.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  });

  test('freezes the live picture after a loss until the next keyframe', async ({ page }) => {
    // Given a live picture that never asks for keyframes
    await open(page, 'Live');
    await page.getByLabel('Shorter side').selectOption('180');
    await page.getByLabel('Ask for a keyframe after a loss').uncheck();
    await page.getByRole('button', { name: 'Start with the test picture' }).click();
    await expect.poll(async () => Number(await page.locator('[data-stat="fps"]').innerText())).toBeGreaterThan(3);

    // When packets are lost
    await page.getByLabel('Lost packets').fill('30');

    // Then the picture freezes
    await expect(page.getByText('Frozen: waiting for a keyframe')).toBeVisible();

    // When the loss ends and a keyframe is sent
    await page.getByLabel('Lost packets').fill('0');
    await page.getByRole('button', { name: 'Send a keyframe' }).click();

    // Then the picture moves again, until it is stopped
    await expect(page.getByText('After decoding')).toBeVisible();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start with the test picture' })).toBeVisible();
  });

  test('encodes sound at several bitrates', async ({ page }) => {
    // Given the audio section
    await open(page, 'Audio');

    // When the test sound is encoded
    await page.getByRole('button', { name: 'Test sound' }).click();
    const rows = page.getByTestId('codec-audio').getByRole('row', { name: /^Opus/ });
    await expect(rows).toHaveCount(4);

    // Then the files grow with the bitrate, and can be saved
    const csv = (await saved(page, 'Results (CSV)')).toString('utf8').split('\n').filter((line) => line.startsWith('opus,'));
    const sizes = csv.map((line) => Number(line.split(',')[3]));
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes[0]).toBeLessThan(60_000);
    expect((await saved(page, 'Download Opus, 96 kb/s')).subarray(0, 4).toString()).toBe('OggS');
  });
});
