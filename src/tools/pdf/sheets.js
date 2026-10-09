/** Turns extracted PDF tables into sheets, numbers, an .xlsx file or CSV. No PDF code in here, so pages can import it directly. */
import { strToU8, zipSync } from 'fflate';

const MAX_SHEET_NAME = 31;

// --- Numbers ------------------------------------------------------------------------

/** A cell's text as a number, or null. `mode` is auto, comma (1.234,56) or dot (1,234.56). */
export function toNumber(raw, mode = 'auto') {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!/^[-−+]?\(?[-−]?\d[\d .,']*\)?$/.test(text)) return null;
  const negative = /^[-−]|^\(/.test(text) || /^[-−+]?\([-−]/.test(text);
  let core = text.replace(/[-−+()\s']/g, '');
  if (!/\d$/.test(core)) return null;
  const comma = core.lastIndexOf(',');
  const dot = core.lastIndexOf('.');
  let decimal = null;
  if (mode === 'comma') decimal = ',';
  else if (mode === 'dot') decimal = '.';
  else if (comma !== -1 && dot !== -1) decimal = comma > dot ? ',' : '.';
  else if (comma !== -1 || dot !== -1) {
    const sep = comma !== -1 ? ',' : '.';
    const parts = core.split(sep);
    // One separator followed by exactly three digits is a thousands mark (1,234 or 1.234); otherwise a decimal point.
    decimal = parts.length === 2 && !(parts[1].length === 3 && parts[0].length <= 3 && parts[0] !== '0') ? sep : null;
  }
  const other = decimal === ',' ? '.' : ',';
  if (decimal && core.split(decimal).length > 2) return null;
  core = core.split(other).join('');
  if (decimal) core = core.replace(decimal, '.');
  // Leading zeros (codes, phone numbers) and very long digit strings (IDs, IBAN parts) are text, not quantities.
  if (/^0\d/.test(core) || core.replace('.', '').length > 15) return null;
  const value = Number(core);
  return Number.isFinite(value) ? (negative ? -value : value) : null;
}

// --- Workbook -----------------------------------------------------------------------

const escapeXml = (text) =>
  [...text]
    .filter((char) => char.charCodeAt(0) >= 32 || char === '\t' || char === '\n' || char === '\r')
    .join('')
    .replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
const columnName = (n) => {
  let name = '';
  for (let k = n + 1; k > 0; k = Math.floor((k - 1) / 26)) name = String.fromCharCode(65 + ((k - 1) % 26)) + name;
  return name;
};

function sheetXml(rows) {
  const widths = [];
  const xmlRows = rows.map((row, r) => {
    const cells = row
      .map((cell, c) => {
        if (cell === '' || cell === null) return '';
        widths[c] = Math.max(widths[c] ?? 6, Math.min(60, String(cell).length + 2));
        const ref = `${columnName(c)}${r + 1}`;
        return typeof cell === 'number'
          ? `<c r="${ref}"><v>${cell}</v></c>`
          : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
      })
      .join('');
    return `<row r="${r + 1}">${cells}</row>`;
  });
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${xmlRows.join('')}</sheetData></worksheet>`;
}

function uniqueName(name, used) {
  const base = name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, MAX_SHEET_NAME) || 'Sheet';
  let candidate = base;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base.slice(0, MAX_SHEET_NAME - String(n).length - 1)} ${n}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

/** @param {{ name: string, rows: (string|number)[][] }[]} sheets @returns {Uint8Array} an .xlsx file */
export function buildXlsx(sheets) {
  const used = new Set();
  const named = sheets.map((sheet) => ({ ...sheet, name: uniqueName(sheet.name, used) }));
  const files = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${named.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${named.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    ),
  };
  named.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet.rows));
  });
  return zipSync(files);
}

/** One sheet as CSV (UTF-8 with a byte order mark, so Excel reads accents right). */
export function toCsv(rows, delimiter = ',') {
  const quote = (cell) => {
    const text = cell === null || cell === undefined ? '' : String(cell);
    return /["\n\r]/.test(text) || text.includes(delimiter) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `${String.fromCharCode(0xfeff)}${rows.map((row) => row.map(quote).join(delimiter)).join('\r\n')}\r\n`;
}

/**
 * Turns extracted blocks into sheets.
 * @param {'page'|'table'} layout   one sheet per page, or one per table
 * @param {{ text: boolean, numbers: 'text'|'auto'|'comma'|'dot' }} options
 */
export function buildSheets(pages, layout, { text, numbers }, labels) {
  const convert = (cell) => (numbers === 'text' ? cell : (toNumber(cell, numbers) ?? cell));
  const tableRows = (block) => block.rows.map((row) => row.map(convert));
  if (layout === 'table') {
    const sheets = [];
    for (const page of pages) {
      let n = 0;
      for (const block of page.blocks) if (block.type === 'table') sheets.push({ name: labels.table.replace('{page}', page.number).replace('{n}', ++n), rows: tableRows(block) });
    }
    return sheets;
  }
  return pages
    .map((page) => {
      const rows = [];
      for (const block of page.blocks) {
        if (block.type === 'table') {
          if (rows.length) rows.push([]);
          rows.push(...tableRows(block));
          rows.push([]);
        } else if (text) rows.push([block.text]);
      }
      while (rows.at(-1)?.length === 0) rows.pop();
      return { name: labels.page.replace('{page}', page.number), rows };
    })
    .filter((sheet) => sheet.rows.length);
}
