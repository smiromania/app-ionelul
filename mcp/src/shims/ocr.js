/** OCR needs a canvas; the server reads text layers only. */
export const OCR_LANGUAGES = [];
export const OCR_DPI = 300;

export function createOcr() {
  throw new Error('OCR is not available in the MCP server yet');
}

export function recognize() {
  throw new Error('OCR is not available in the MCP server yet');
}
