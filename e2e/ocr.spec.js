import { expect, test } from './fixtures.js';

const XML = [
  '</cac:PostalAddress>',
  '<cac:PartyTaxScheme>',
  '  <cbc:CompanyID>RO12345678</cbc:CompanyID>',
  '  <cac:TaxScheme>',
  '    <cbc:ID>VAT</cbc:ID>',
  '  </cac:TaxScheme>',
  '</cac:PartyTaxScheme>',
  '<cac:PartyLegalEntity>',
  '  <cbc:RegistrationName>Exemplu Romania</cbc:RegistrationName>',
  '  <cbc:CompanyID>12345678</cbc:CompanyID>',
  '</cac:PartyLegalEntity>',
];

/** A blurry, zoomed-in screenshot of XML in a code editor, its first line cut in half by the top edge. */
async function xmlScreenshot(page) {
  const base64 = await page.evaluate(async (lines) => {
    const small = new OffscreenCanvas(600, 187);
    const sctx = small.getContext('2d');
    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, small.width, small.height);
    sctx.fillStyle = '#111111';
    sctx.font = '13px monospace';
    sctx.textBaseline = 'middle';
    lines.forEach((line, i) => sctx.fillText(line, 36, i * 17));
    const canvas = new OffscreenCanvas(1800, 561);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }, XML);
  return { name: 'xml.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

test.describe('OCR', () => {
  test('reads code text even when a cut-off line at the top reads as noise', async ({ page }) => {
    // Given a screenshot of XML whose top line is cut off
    await page.goto('/ocr');

    // When it is recognized
    await page.locator('input[type="file"]').first().setInputFiles(await xmlScreenshot(page));

    // Then the readable lines come through
    const text = page.getByLabel('Recognized text (you can edit it)');
    await expect(text).toHaveValue(/PartyTaxScheme/, { timeout: 60_000 });
    await expect(text).toHaveValue(/RegistrationName/);
  });
});
