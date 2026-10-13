import { downloaded } from './support/images.js';
import { expect, test } from './fixtures.js';

/**
 * Stand in for the AI workers, whose models the offline runs cannot
 * download: "Whisper" hears two Romanian sentences, and the "translator"
 * shouts each segment back.
 */
const FAKE_WHISPER = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'transcribe') return;
  self.postMessage({ type: 'progress', id: data.id, done: 1, total: 1 });
  self.postMessage({
    type: 'result',
    id: data.id,
    text: 'Bună ziua tuturor. Astăzi vorbim despre munte.',
    chunks: [
      { text: ' Bună ziua tuturor.', timestamp: [0, 1.5] },
      { text: ' Astăzi vorbim despre munte.', timestamp: [1.5, 3] },
    ],
  });
});
`;
const FAKE_TRANSLATOR = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'translate') return;
  self.postMessage({ type: 'result', id: data.id, chunks: data.chunks.map((chunk) => chunk.toUpperCase()) });
});
`;

/** Three seconds of a 440 Hz tone as a 16 kHz mono WAV. */
function toneWav() {
  const rate = 16000;
  const samples = rate * 3;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
  return { name: 'interviu.wav', mimeType: 'audio/wav', buffer };
}

test.describe('Speech to text', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (/\.type!==`transcribe`/.test(body)) await route.fulfill({ response, body: FAKE_WHISPER });
      else if (/\.type===`translate`/.test(body)) await route.fulfill({ response, body: FAKE_TRANSLATOR });
      else await route.fulfill({ response, body });
    });
  });

  test('translates the subtitles and keeps their timings', async ({ page }) => {
    // Given a recording transcribed into two Romanian segments
    await page.goto('/speech-to-text');
    await page.locator('input[type="file"]').first().setInputFiles(toneWav());
    await page.getByRole('button', { name: 'Transcribe', exact: true }).click();
    await expect(page.getByLabel('Transcript')).toHaveValue('Bună ziua tuturor. Astăzi vorbim despre munte.');

    // Then the spoken language is recognised for the translation
    await expect(page.getByLabel('Spoken language')).toHaveValue('ro');

    // When the subtitles are translated into German
    await page.getByLabel('Translate into').selectOption('de');
    await page.getByRole('button', { name: 'Translate', exact: true }).click();
    await expect(page.getByLabel(/^Translation/)).toHaveValue('BUNĂ ZIUA TUTUROR. ASTĂZI VORBIM DESPRE MUNTE.');

    // Then the SRT keeps each segment's timing, with the translated text
    const download = page.waitForEvent('download');
    await page.locator('.stt-result .panel-group').last().getByRole('button', { name: 'SRT subtitles' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('interviu-de.srt');
    expect((await downloaded(file)).toString('utf8')).toBe(
      '1\n00:00:00,000 --> 00:00:01,500\nBUNĂ ZIUA TUTUROR.\n\n2\n00:00:01,500 --> 00:00:03,000\nASTĂZI VORBIM DESPRE MUNTE.\n',
    );
  });
});
