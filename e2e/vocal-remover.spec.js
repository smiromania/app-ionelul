import { unzipSync } from 'fflate';
import { downloaded } from './support/images.js';
import { fakeWorkers, stereoWav, wavPeak } from './support/workers.js';
import { expect, test } from './fixtures.js';

/** A "separator" that puts the left channel in the vocals and the right one in the drums. */
const FAKE_SEPARATOR = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'separate') return;
  const silent = () => new Float32Array(data.left.length);
  const stems = [
    { left: data.right.slice(), right: data.right.slice() },
    { left: silent(), right: silent() },
    { left: silent(), right: silent() },
    { left: data.left.slice(), right: data.left.slice() },
  ];
  self.postMessage({ type: 'result', id: data.id, stems, backend: 'fake' });
});
`;
async function split(page) {
  await fakeWorkers(page, { separate: FAKE_SEPARATOR });
  await page.goto('/vocal-remover');
  await page.locator('input[type="file"]').setInputFiles(stereoWav(2, [440, 0]));
  await page.getByRole('button', { name: 'Split the song' }).click();
  await expect(page.getByRole('group', { name: 'Mixer' })).toBeVisible();
  await page.getByLabel('Format').selectOption('wav');
}
async function saved(page, name) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  const file = await download;
  return { name: file.suggestedFilename(), buffer: await downloaded(file) };
}

test.describe('Vocal remover', () => {
  test('saves the instrumental without the voice, and the voice alone', async ({ page }) => {
    // Given a song with only a voice, split into stems
    await split(page);

    // When the instrumental and the vocals are saved
    const instrumental = await saved(page, 'Instrumental');
    const vocals = await saved(page, 'Vocals');

    // Then only the vocals have sound
    expect(instrumental.name).toBe('song-instrumental.wav');
    expect(wavPeak(instrumental.buffer)).toBe(0);
    expect(vocals.name).toBe('song-vocals.wav');
    expect(wavPeak(vocals.buffer)).toBeGreaterThan(0.2);
  });

  test('saves the mix at the chosen volumes', async ({ page }) => {
    // Given the karaoke mix, which leaves the voice out
    await split(page);
    await expect(page.getByRole('button', { name: 'Karaoke' })).toHaveAttribute('aria-pressed', 'true');

    // When the voice is brought back at half volume
    await page.getByLabel('Volume: Vocals').fill('50');
    const mix = await saved(page, 'My mix');

    // Then the mix has it at half its level
    expect(wavPeak(mix.buffer)).toBeCloseTo(0.122, 2);
  });

  test('downloads all the stems as MP3 in one ZIP', async ({ page }) => {
    // Given a split song
    await split(page);
    await page.getByLabel('Format').selectOption('mp3');

    // When everything is downloaded
    const zip = await saved(page, 'All stems (ZIP)');

    // Then the ZIP has the four stems and the instrumental
    expect(Object.keys(unzipSync(zip.buffer)).sort()).toEqual(['bass', 'drums', 'instrumental', 'other', 'vocals'].map((stem) => `song-${stem}.mp3`));
  });

  test('plays, mutes and solos the stems', async ({ page }) => {
    // Given a split song
    await split(page);

    // When it plays with the vocals soloed
    await page.getByRole('button', { name: 'Solo: Vocals' }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();

    // Then the position moves and only the vocals stay lit
    await expect(page.locator('.stem-row--off')).toHaveCount(3);
    await expect.poll(async () => Number(await page.getByLabel('Position in the song').inputValue())).toBeGreaterThan(0.2);
    await page.getByRole('button', { name: 'Pause' }).click();
  });

  test('refuses a file that is not audio', async ({ page }) => {
    // Given the page
    await page.goto('/vocal-remover');

    // When a broken file is opened
    await page.locator('input[type="file"]').setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not a song') });

    // Then the page says it can't be read
    await expect(page.getByRole('alert')).toContainText('This file could not be read.');
  });
});
