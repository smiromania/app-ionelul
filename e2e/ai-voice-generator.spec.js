import { downloaded } from './support/images.js';
import { fakeWorkers, wavPeak } from './support/workers.js';
import { expect, test } from './fixtures.js';

/** A "voice" that beeps for a second per part and names each part's voice in its cue. */
const FAKE_VOICE = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'speak') return;
  const rate = 44100;
  const samples = Float32Array.from({ length: rate * data.parts.length }, (_, i) => Math.sin(i / 16) * 0.5);
  const cues = data.parts.map((part, i) => ({ text: part.voice + ' ' + data.lang + ' ' + (part.tag ? 'sound:' + part.tag : part.text), start: i, end: i + 1 }));
  self.postMessage({ type: 'result', id: data.id, samples, rate, cues });
});
`;
async function saved(page, name) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  return downloaded(await download);
}

test.describe('AI voice generator', () => {
  test.beforeEach(({ page }) => fakeWorkers(page, { speak: FAKE_VOICE }));

  test('reads a dialogue with a voice for each speaker', async ({ page }) => {
    // Given a dialogue in Romanian, whose second line has its own voice
    await page.goto('/ai-voice-generator');
    await page.locator('#aiv-lang').selectOption('ro');
    await page.getByLabel('Text to read').fill('Bună ziua!\n[M2] Salut, ce mai faci?');

    // When the recording is created
    await page.getByRole('button', { name: 'Create the recording' }).click();
    await expect(page.locator('audio')).toBeVisible();

    // Then the subtitles show who says what and when
    const srt = (await saved(page, 'Download SRT')).toString('utf8');
    expect(srt).toContain('00:00:00,000 --> 00:00:01,000\nF1 ro Bună ziua!');
    expect(srt).toContain('00:00:01,000 --> 00:00:02,000\nM2 ro Salut, ce mai faci?');
  });

  test('makes the sound of a tag instead of reading it out', async ({ page }) => {
    // Given a Romanian text with a breath between two sentences
    await page.goto('/ai-voice-generator');
    await page.locator('#aiv-lang').selectOption('ro');
    const text = page.getByLabel('Text to read');
    await text.fill('Bună ziua!');
    await page.getByRole('button', { name: '+ Breath' }).click();
    await text.press('ControlOrMeta+End');
    await text.pressSequentially('Ce mai faci?');

    // When the recording is created
    await page.getByRole('button', { name: 'Create the recording' }).click();
    await expect(page.locator('audio')).toBeVisible();

    // Then the breath is a sound of its own and no text holds the tag
    const srt = (await saved(page, 'Download SRT')).toString('utf8');
    expect(srt.match(/^F1 ro .*$/gm)).toEqual(['F1 ro Bună ziua!', 'F1 ro sound:breath', 'F1 ro Ce mai faci?']);
  });

  test('downloads the recording as MP3 and WAV', async ({ page }) => {
    // Given a recording
    await page.goto('/ai-voice-generator');
    await page.getByLabel('Text to read').fill('Hello there.');
    await page.getByRole('button', { name: 'Create the recording' }).click();

    // When both files are downloaded
    const mp3 = await saved(page, 'Download MP3');
    const wav = await saved(page, 'Download WAV');

    // Then they hold the sound
    expect(mp3.length).toBeGreaterThan(5000);
    expect(wav.length).toBe(44 + 44100 * 2);
    expect(wavPeak(wav)).toBeCloseTo(0.5, 1);
  });

  test('tries only the first part', async ({ page }) => {
    // Given a text of two paragraphs
    await page.goto('/ai-voice-generator');
    await page.getByLabel('Text to read').fill('First part.\n\nSecond part.');

    // When the first part is tried
    await page.getByRole('button', { name: 'Try the first part' }).click();
    await expect(page.locator('audio')).toBeVisible();

    // Then only that part is read
    expect((await saved(page, 'Download SRT')).toString('utf8')).not.toContain('Second part.');
  });

  test('starts with the language of the page', async ({ page }) => {
    // Given the German page, When it opens
    await page.goto('/de/ai-voice-generator');

    // Then German is chosen
    await expect(page.locator('#aiv-lang')).toHaveValue('de');
  });
});
