import { expect, test } from './fixtures.js';

async function expectWholeRow(page, path) {
  // Given a workspace tool opened on a desktop screen
  await page.goto(path);
  const tool = page.locator('section.tool-page');
  await expect(tool.locator('h1').first()).toBeVisible();

  // When its layout is measured
  const width = (await tool.boundingBox()).width;
  const howItWorks = page.getByRole('heading', { name: 'How it works' });
  const related = page.getByRole('heading', { name: 'Related tools' });

  // Then the tool takes the whole row and its related tools sit under "How it works"
  expect(width).toBeGreaterThan(900);
  await expect(related).toHaveCount(1);
  await expect(related).toBeVisible();
  expect((await related.boundingBox()).y).toBeGreaterThan((await howItWorks.boundingBox()).y);
}

test.describe('Wide workspace tools', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('PDF tools takes the whole row, with related tools below', async ({ page }) => {
    await expectWholeRow(page, '/pdf-tools');
  });

  for (const [name, path] of [
    ['Images to PDF', '/images-to-pdf'],
    ['Document scanner', '/document-scanner'],
    ['OCR', '/ocr'],
    ['e-Factura viewer', '/e-factura'],
    ['Invoice maker', '/invoice-maker'],
    ['CV maker', '/cv-maker'],
    ['Photo editor', '/photo-editor'],
    ['Background remover', '/background-remover'],
    ['Blur faces', '/blur-faces'],
    ['Text on image', '/text-on-image'],
    ['Collage maker', '/collage-maker'],
    ['Image to SVG', '/image-to-svg'],
    ['AI image upscaler', '/image-upscaler'],
    ['Markdown editor', '/markdown-editor'],
    ['Text diff', '/text-diff'],
    ['Salary calculator', '/salary-calculator'],
    ['Teleprompter', '/teleprompter'],
    ['PDF compare', '/pdf-compare'],
    ['Text behind subject', '/text-behind-image'],
    ['Auto subtitles', '/auto-subtitles'],
    ['Vocal remover', '/vocal-remover'],
    ['Photo to 3D', '/photo-to-3d'],
    ['AI voice generator', '/ai-voice-generator'],
    ['Codec lab', '/codec-lab'],
    ['Car diagnostics', '/car-diagnostics'],
  ]) {
    test(`${name} takes the whole row, with related tools below`, async ({ page }) => {
      await expectWholeRow(page, path);
    });
  }
});
