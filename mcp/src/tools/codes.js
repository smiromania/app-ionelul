import path from 'node:path';
import { z } from 'zod';
import { TYPES, bwipOptions, errorText, hasText, loadBwip, renderSvg as barcodeSvg, withDpi } from '../../../src/tools/barcode.js';
import { CONTENT_TYPES, DEFAULT_FIELDS, buildPayload } from '../../../src/tools/qr/payload.js';
import { DOT_STYLES, EYE_DOT_STYLES, EYE_FRAME_STYLES, makeMatrix, renderSvg as qrSvg } from '../../../src/tools/qr/render.js';
import { formatLabel, parseContent } from '../../../src/tools/scan/parse.js';
import { encodePng, hexToRgba } from '../png.js';
import { kb, read, resolve, write } from '../io.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const formatOf = (output, fallback) => (path.extname(output ?? '').toLowerCase() === '.svg' ? 'svg' : path.extname(output ?? '') ? 'png' : fallback);
const hex = (value) => `#${hexToRgba(value).slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('')}`;

/** The QR matrix drawn as plain square modules, `scale` pixels each. */
function qrPng(matrix, margin, scale, fg, bg) {
  const side = (matrix.count + 2 * margin) * scale;
  const rgba = new Uint8Array(side * side * 4);
  const [dark, light] = [hexToRgba(fg), hexToRgba(bg)];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const r = Math.floor(y / scale) - margin;
      const c = Math.floor(x / scale) - margin;
      const on = r >= 0 && c >= 0 && r < matrix.count && c < matrix.count && matrix.isDark(r, c);
      rgba.set(on ? dark : light, (y * side + x) * 4);
    }
  }
  return { png: encodePng(side, side, rgba), side };
}

const fieldList = Object.entries(DEFAULT_FIELDS)
  .map(([type, fields]) => `${type}: ${Object.keys(fields).join(', ')}`)
  .join('; ');

export function register(server) {
  server.registerTool(
    'qr_create',
    {
      title: 'Create a QR code',
      description:
        'Makes a QR code as SVG (styled dots and eyes, any size) or PNG (square modules) from text, a link, Wi-Fi login, e-mail, phone, SMS, contact card, location or calendar event. ' +
        `Fields per type: ${fieldList}. UTF-8, so diacritics and emoji work.`,
      inputSchema: {
        type: z.enum(CONTENT_TYPES).optional().describe('Default text'),
        fields: z.record(z.string(), z.union([z.string(), z.boolean()])).optional().describe('Fields of the type, e.g. {"ssid":"Home","password":"..."}'),
        text: z.string().optional().describe('Shortcut for type text / the url of type url'),
        output: z.string().describe('.svg or .png file'),
        level: z.enum(['L', 'M', 'Q', 'H']).optional().describe('Error correction (default M)'),
        size: z.number().int().min(64).max(8000).optional().describe('PNG width in pixels (default 1024)'),
        margin: z.number().int().min(0).max(16).optional().describe('Quiet zone in modules (default 4)'),
        color: z.string().optional().describe('Hex, default #000000'),
        background: z.string().optional().describe('Hex or "transparent", default #ffffff'),
        dotStyle: z.enum(DOT_STYLES).optional().describe('SVG only'),
        eyeFrameStyle: z.enum(EYE_FRAME_STYLES).optional().describe('SVG only'),
        eyeDotStyle: z.enum(EYE_DOT_STYLES).optional().describe('SVG only'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ type = 'text', fields = {}, text, output, level = 'M', size = 1024, margin = 4, color = '#000000', background = '#ffffff', dotStyle = 'square', eyeFrameStyle = 'square', eyeDotStyle = 'square', overwrite }) => {
      const values = { ...DEFAULT_FIELDS[type], ...fields };
      if (text !== undefined) values[type === 'url' ? 'url' : 'text'] = text;
      const payload = buildPayload(type, values);
      if (!payload) throw new Error(`Nothing to encode: fill the ${type} fields (${Object.keys(DEFAULT_FIELDS[type]).join(', ')})`);
      let matrix;
      try {
        matrix = makeMatrix(payload, level);
      } catch {
        throw new Error('Too much content for a QR code at this error-correction level');
      }
      let bytes;
      if (formatOf(output, 'png') === 'svg') {
        const svg = qrSvg(matrix, {
          margin,
          dotStyle,
          eyeFrameStyle,
          eyeDotStyle,
          colors: { type: 'solid', color1: hex(color), color2: hex(color), rotation: 0 },
          eyeColor: null,
          background: background === 'transparent' ? 'transparent' : hex(background),
          logo: null,
          frame: null,
        });
        bytes = new TextEncoder().encode(svg);
      } else {
        const scale = Math.max(1, Math.floor(size / (matrix.count + 2 * margin)));
        ({ png: bytes } = qrPng(matrix, margin, scale, color, background));
      }
      const target = await write(output, bytes, { overwrite });
      return reply(`Wrote ${target}, ${kb(bytes)}: ${matrix.count}x${matrix.count} modules, level ${level}\nContent: ${payload}`);
    },
  );

  server.registerTool(
    'barcode_create',
    {
      title: 'Create a barcode',
      description:
        'Makes a barcode as SVG (sized in mm, prints at exact size) or PNG (at a DPI, written into the file): EAN-13, EAN-8, UPC-A, UPC-E, ISBN, Code 128, Code 39, Code 93, ITF-14, ' +
        'Interleaved 2 of 5, GS1-128, Codabar, Data Matrix, GS1 Data Matrix, PDF417 and Aztec. EAN/UPC check digits are added when left out.',
      inputSchema: {
        type: z.enum(Object.keys(TYPES)),
        text: z.string().describe('The value, e.g. "590123412345" or "(01)09501101530003(17)271231"'),
        output: z.string().describe('.svg or .png file'),
        moduleMM: z.number().min(0.1).max(5).optional().describe('Narrowest bar in mm (default per type, e.g. 0.33 for EAN)'),
        heightMM: z.number().min(2).max(200).optional().describe('Bar height in mm (1D codes)'),
        dpi: z.number().int().min(72).max(1200).optional().describe('PNG resolution (default 300)'),
        showText: z.boolean().optional().describe('Human-readable line under 1D codes (default true)'),
        color: z.string().optional(),
        background: z.string().optional().describe('Hex or "transparent"'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ type, text, output, moduleMM, heightMM, dpi = 300, showText = true, color = '#000000', background = '#ffffff', overwrite }) => {
      const bwip = await loadBwip();
      const spec = TYPES[type];
      const o = {
        moduleMM: moduleMM ?? spec.moduleMM,
        heightMM: heightMM ?? spec.heightMM ?? 15,
        showText: hasText(type) && showText,
        barColor: hex(color),
        background: background === 'transparent' ? '#ffffff' : hex(background),
        transparent: background === 'transparent',
        quietZone: 10,
        rotate: 'N',
        guards: true,
        bearer: true,
      };
      let bytes;
      let size;
      try {
        if (formatOf(output, 'png') === 'svg') {
          const { svg, widthMM, heightMM: h } = barcodeSvg(type, text, o);
          bytes = new TextEncoder().encode(svg);
          size = `${widthMM.toFixed(1)} x ${h.toFixed(1)} mm`;
        } else {
          const scale = Math.max(1, Math.round((o.moduleMM * dpi) / 25.4));
          const png = await bwip.toBuffer(bwipOptions(type, text, o, scale, (scale * 25.4) / dpi));
          bytes = new Uint8Array(await (await withDpi(new Blob([png], { type: 'image/png' }), dpi)).arrayBuffer());
          size = `${dpi} DPI`;
        }
      } catch (error) {
        throw new Error(`Not a valid ${type} value: ${errorText(error)}`, { cause: error });
      }
      const target = await write(output, bytes, { overwrite });
      return reply(`Wrote ${target}, ${kb(bytes)}, ${size}`);
    },
  );

  server.registerTool(
    'code_read',
    {
      title: 'Read QR codes and barcodes',
      description:
        'Finds and decodes every QR code, Micro QR, Data Matrix, Aztec, PDF417 and 1D barcode (EAN, UPC, Code 128/39/93, ITF, Codabar, DataBar) in a PNG, JPEG, GIF or BMP image, ' +
        'and explains the content: Wi-Fi login, contact card, event, payment, GS1 fields, product code or link (with its domain).',
      inputSchema: { files: z.array(z.string()).min(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ files }) => {
      const { readBarcodes } = await import('zxing-wasm/reader');
      const lines = [];
      for (const file of files) {
        const results = (await readBarcodes(await read(file), { tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, tryDenoise: true, maxNumberOfSymbols: 64 })).filter(
          (r) => r.isValid,
        );
        if (files.length > 1) lines.push(`${resolve(file)}:`);
        if (!results.length) lines.push('  No code found');
        for (const result of results) {
          const { type, ...details } = parseContent(result.text, result.format);
          const extra = Object.entries(details)
            .filter(([, value]) => value !== '' && value != null && typeof value !== 'object')
            .map(([key, value]) => `${key}: ${value}`);
          if (details.items) extra.push(...details.items.map((item) => `(${item.ai}) ${item.key}: ${item.value}`));
          lines.push(`- ${formatLabel(result.format)}${result.ecLevel ? `, level ${result.ecLevel}` : ''}: ${result.text}`, `  type: ${type}`, ...extra.map((line) => `  ${line}`));
        }
      }
      return reply(lines.join('\n'));
    },
  );
}
