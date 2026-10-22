import { pdfFile } from './support/files.js';
import { expect, test } from './fixtures.js';

/** Stands in for the translation worker, whose models the offline runs cannot download: it shouts each chunk. */
const FAKE_WORKER = `
self.addEventListener('message', ({ data }) => {
  if (data.type !== 'translate') return;
  self.postMessage({ type: 'progress', id: data.id, done: data.chunks.length, total: data.chunks.length });
  self.postMessage({ type: 'result', id: data.id, chunks: data.chunks.map((chunk) => chunk.toUpperCase()) });
});
`;

test.describe('Translate & Summarize', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/assets\/worker-[^/]+\.js$/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (/\.type[!=]==`translate`/.test(body)) await route.fulfill({ response, body: FAKE_WORKER });
      else await route.fulfill({ response, body });
    });
    await page.goto('/translator');
  });

  test('recognises the language and keeps the layout of the translated text', async ({ page }) => {
    // Given a short Romanian letter
    await page.getByLabel('Text', { exact: true }).fill('Bună ziua! Vă scriu pentru a confirma programarea de mâine.\n\nCu stimă,\nIonel');

    // Then its language is recognised and the route is explained
    await expect(page.getByText('looks like Romanian')).toBeVisible();
    await page.getByLabel('To', { exact: true }).selectOption('de');
    await expect(page.getByText('A multilingual AI model covers this pair')).toBeVisible();

    // When it is translated
    await page.getByRole('button', { name: 'Translate', exact: true }).click();

    // Then every sentence and line comes back in place, blank line included
    await expect(page.getByLabel('Translation')).toHaveValue('BUNĂ ZIUA! VĂ SCRIU PENTRU A CONFIRMA PROGRAMAREA DE MÂINE.\n\nCU STIMĂ,\nIONEL');
  });

  test('summarises a text with its key sentences, without any model', async ({ page }) => {
    // Given eight sentences about Romania
    await page.getByText('Summarize', { exact: true }).click();
    await page
      .getByLabel('Text', { exact: true })
      .fill(
        'Romania is a country in Southeast Europe. Its capital is Bucharest, the largest city in Romania. The country has a population of about 19 million people. Romania joined the European Union in 2007. The Carpathian Mountains cross the country from north to west. The Danube forms much of the border with Serbia and Bulgaria. Romanian is the official language of Romania. Tourism in the mountains and on the Black Sea coast is important for the economy.',
      );

    // When a quarter is kept
    await page.getByLabel('Length').fill('25');
    await page.getByRole('button', { name: 'Summarize', exact: true }).click();

    // Then two of the original sentences are listed, in their original order
    const output = page.getByLabel('Summary', { exact: true });
    await expect(output).toHaveValue(/^• /);
    const summary = await output.inputValue();
    const lines = summary.split('\n');
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(line).toMatch(/^• [A-Z].+\.$/);
    expect(lines[0]).toBe('• Romania is a country in Southeast Europe.');
  });

  test('reads the text of a PDF', async ({ page }) => {
    // When a two-page PDF is opened
    await page.locator('input[type="file"]').last().setInputFiles(await pdfFile(2, 'report.pdf', 'Chapter'));

    // Then its text fills the editor, page by page
    await expect(page.getByLabel('Text', { exact: true })).toHaveValue('Chapter 1\n\nChapter 2');
  });

  test.describe('on an iPhone', () => {
    test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });

    test('goes through English instead of the large model, and turns down pairs only it covers', async ({ page }) => {
      // Given a Romanian text
      await page.getByLabel('Text', { exact: true }).fill('Bună ziua! Vă scriu pentru a confirma programarea de mâine.');
      await expect(page.getByText('looks like Romanian')).toBeVisible();

      // When German is picked
      await page.getByLabel('To', { exact: true }).selectOption('de');

      // Then it goes through English and can be translated
      await expect(page.getByText('Translated through English with two AI models')).toBeVisible();
      await page.getByRole('button', { name: 'Translate', exact: true }).click();
      await expect(page.getByLabel('Translation')).toHaveValue('BUNĂ ZIUA! VĂ SCRIU PENTRU A CONFIRMA PROGRAMAREA DE MÂINE.');

      // When Polish is picked, which only the large model covers
      await page.getByLabel('To', { exact: true }).selectOption('pl');

      // Then the phone is told to use a computer, and nothing can be started
      await expect(page.getByText('This language pair needs an AI model too large for phones and tablets.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeDisabled();
    });
  });
});
