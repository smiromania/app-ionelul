import { readFileSync } from 'node:fs';
import { downloaded } from './support/images.js';
import { fakeWorkers } from './support/workers.js';
import { expect, test } from './fixtures.js';

const FAKE_WHISPER = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'transcribe') return;
  self.postMessage({ type: 'result', id: data.id, language: 'en', text: 'x', chunks: [
    { text: ' Welcome to the mountain house', timestamp: [0, 1] },
    { text: ' Let us go inside now', timestamp: [1, 2] },
  ] });
});
`;
const FAKE_TRANSLATOR = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'translate') return;
  self.postMessage({ type: 'result', id: data.id, chunks: data.chunks.map((chunk) => 'RO ' + chunk) });
});
`;
/** Ana says the first line, and Dan the second. */
const FAKE_SPEAKERS = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'diarize') return;
  self.postMessage({ type: 'result', turns: [
    { start: 0, end: 1, speaker: 0 },
    { start: 1, end: 2, speaker: 1 },
  ] });
});
`;
const video = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: readFileSync(new URL('./support/media/watermark.mp4', import.meta.url)) };

async function open(page, fakes = {}) {
  await fakeWorkers(page, { transcribe: FAKE_WHISPER, translate: FAKE_TRANSLATOR, diarize: FAKE_SPEAKERS, ...fakes });
  await page.goto('/auto-subtitles');
  await page.locator('input[type="file"]').setInputFiles(video);
  await expect(page.locator('.sub-player')).toBeVisible();
}
async function createWithSpeakers(page) {
  await page.getByLabel('Tell the speakers apart').check();
  await page.getByRole('button', { name: 'Create subtitles' }).click();
}
async function saved(page, name) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  return downloaded(await download);
}

test.describe('Auto subtitles', () => {
  test('writes the subtitles from the speech and saves them corrected', async ({ page }) => {
    // Given a video whose speech was written down
    await open(page);
    await page.getByRole('button', { name: 'Create subtitles' }).click();
    await expect(page.getByLabel('Text 1')).toHaveValue('Welcome to the mountain house');

    // When a line is corrected and the file is saved
    await page.getByLabel('Text 2').fill('Let us go outside now');
    const srt = (await saved(page, 'SRT')).toString('utf8');

    // Then the file has the corrected text with its times
    expect(srt).toBe('1\n00:00:00,000 --> 00:00:01,000\nWelcome to the mountain house\n\n2\n00:00:01,000 --> 00:00:02,000\nLet us go outside now\n');
  });

  test('translates every line and keeps the times', async ({ page }) => {
    // Given English subtitles
    await open(page);
    await page.getByRole('button', { name: 'Create subtitles' }).click();

    // When they are translated into Romanian
    await page.getByLabel('Translate into').selectOption('ro');
    await page.getByRole('button', { name: 'Translate', exact: true }).click();

    // Then every line changes and the times stay
    await expect(page.getByLabel('Text 1')).toHaveValue('RO Welcome to the mountain house');
    await expect(page.getByLabel('Text 2')).toHaveValue('RO Let us go inside now');
    await expect(page.getByLabel('Start 2')).toHaveValue('1');
  });

  test('burns the subtitles into the video', async ({ page }) => {
    // Given subtitles opened from a file, in pure blue without an outline
    await open(page);
    await page.locator('input[accept=".srt,.vtt"]').setInputFiles({ name: 'my.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('1\n00:00:00,000 --> 00:00:02,000\nMMMM MMMM\n') });
    await expect(page.getByLabel('Text 1')).toHaveValue('MMMM MMMM');
    await page.getByRole('button', { name: 'Classic' }).click();
    await page.locator('#as-color').fill('#0000ff');
    await page.getByLabel('Outline width').fill('0');
    await page.getByLabel('Size', { exact: true }).fill('20');

    // When the video is created
    await page.getByRole('button', { name: 'Create the video' }).click();
    await expect(page.getByRole('heading', { name: 'Your video is ready' })).toBeVisible();

    // Then its frames carry the blue text and it still has sound
    const blue = await page.locator('.sub-result').evaluate(async (el) => {
      el.currentTime = 1;
      await new Promise((resolve) => (el.onseeked = resolve));
      const canvas = document.createElement('canvas');
      canvas.width = el.videoWidth;
      canvas.height = el.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(el, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 2] > 170 && data[i] < 90 && data[i + 1] < 90) count++;
      return count;
    });
    expect(blue).toBeGreaterThan(300);
    const file = await saved(page, 'Download the video');
    expect(file.subarray(4, 8).toString()).toBe('ftyp');
    expect(file.includes('mp4a') || file.includes('Opus')).toBe(true);
  });

  test('refuses a file without subtitles', async ({ page }) => {
    // Given an open video
    await open(page);

    // When a file without subtitles is opened
    await page.locator('input[accept=".srt,.vtt"]').setInputFiles({ name: 'notes.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('just notes') });

    // Then the page says so
    await expect(page.getByRole('alert')).toHaveText('No subtitles were found in that file.');
  });

  test('tells the speakers apart and saves their names', async ({ page }) => {
    // Given subtitles made with two speakers told apart
    await open(page);
    await createWithSpeakers(page);
    await expect(page.getByLabel('Speaker on line 1')).toHaveValue('0');
    await expect(page.getByLabel('Speaker on line 2')).toHaveValue('1');

    // When the speakers get names, shown in the subtitles
    await page.getByLabel('Name 1', { exact: true }).fill('Ana');
    await page.getByLabel('Name 2', { exact: true }).fill('Dan');
    await page.getByLabel('Show the names in the subtitles').check();
    const srt = (await saved(page, 'SRT')).toString('utf8');

    // Then the file says who speaks on each line
    expect(srt).toBe('1\n00:00:00,000 --> 00:00:01,000\nAna: Welcome to the mountain house\n\n2\n00:00:01,000 --> 00:00:02,000\nDan: Let us go inside now\n');
  });

  test('moves a line to another speaker', async ({ page }) => {
    // Given subtitles with two speakers and their names shown
    await open(page);
    await createWithSpeakers(page);
    await page.getByLabel('Show the names in the subtitles').check();

    // When the second line is given to the first speaker
    await page.getByLabel('Speaker on line 2').selectOption('Speaker 1');
    const srt = (await saved(page, 'SRT')).toString('utf8');

    // Then the file has both lines said by the same person
    expect(srt).toContain('Speaker 1: Welcome to the mountain house');
    expect(srt).toContain('Speaker 1: Let us go inside now');
  });

  test('cuts a line where another person starts a sentence', async ({ page }) => {
    // Given one line in which two people speak
    const oneLine = FAKE_WHISPER.replace(/chunks: \[[\s\S]*?\n {2}\]/, "chunks: [{ text: ' Are you ready? Yes, I am.', timestamp: [0, 2] }]");
    await open(page, { transcribe: oneLine });

    // When the subtitles are created with the speakers told apart
    await createWithSpeakers(page);

    // Then each person has their own line
    await expect(page.getByLabel('Text 1')).toHaveValue('Are you ready?');
    await expect(page.getByLabel('Text 2')).toHaveValue('Yes, I am.');
    await expect(page.getByLabel('Start 2')).toHaveValue('1');
    await expect(page.getByLabel('Speaker on line 2')).toHaveValue('1');
  });

  test('keeps the subtitles when only one voice is found', async ({ page }) => {
    // Given a recording with a single voice
    await open(page, { diarize: FAKE_SPEAKERS.replace('speaker: 1', 'speaker: 0') });

    // When the speakers are told apart
    await createWithSpeakers(page);

    // Then the page says so and the subtitles stay, without speakers
    await expect(page.getByRole('alert')).toContainText('Only one voice was found.');
    await expect(page.getByLabel('Text 2')).toHaveValue('Let us go inside now');
    await expect(page.getByLabel('Speaker on line 1')).toHaveCount(0);
  });
});
