import path from 'node:path';
import { PDFDocument } from '@cantoo/pdf-lib';
import ImageTracer from 'imagetracerjs';
import { z } from 'zod';
import { PRESETS, tracerOptions } from '../../../src/tools/vector/presets.js';
import { DECODABLE, ENCODABLE, decode, encode, flatten, resize, sniff } from '../images.js';
import { hexToRgba } from '../png.js';
import { besides, kb, read, resolve, write } from '../io.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const EXT = { jpeg: '.jpg', png: '.png', webp: '.webp', avif: '.avif' };

/** Size that fits inside the limits, never larger than the original. */
function fitted(width, height, { maxWidth, maxHeight, scale }) {
  let k = scale ? scale / 100 : 1;
  if (maxWidth) k = Math.min(k, maxWidth / width);
  if (maxHeight) k = Math.min(k, maxHeight / height);
  k = Math.min(k, scale ? scale / 100 : 1);
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

/** Points, portrait. */
const PAPER = { a4: [595.28, 841.89], letter: [612, 792] };

export function register(server) {
  server.registerTool(
    'image_convert',
    {
      title: 'Convert, compress and resize images',
      description:
        'Re-encodes JPEG, PNG, WebP and AVIF images with the Squoosh codecs (MozJPEG, OxiPNG, libwebp, libavif): convert between formats, compress at a quality, ' +
        'and shrink to a maximum width/height or a percentage (Lanczos3, aspect kept, never enlarged). Metadata is not carried over.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        format: z.enum([...ENCODABLE, 'same']).optional().describe('Default same as the input'),
        quality: z.number().int().min(1).max(100).optional().describe('Lossy formats (default 80)'),
        lossless: z.boolean().optional().describe('WebP and AVIF'),
        maxWidth: z.number().int().min(1).optional(),
        maxHeight: z.number().int().min(1).optional(),
        scale: z.number().min(1).max(100).optional().describe('Percent of the original size'),
        background: z.string().optional().describe('Fill for transparent pixels when writing JPEG (default #ffffff)'),
        outputDir: z.string().optional().describe('Default: <name>-converted.<ext> next to each input'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ files, format = 'same', quality = 80, lossless = false, maxWidth, maxHeight, scale, background = '#ffffff', outputDir, overwrite }) => {
      const lines = [];
      for (const file of files) {
        const bytes = await read(file);
        let { image, type } = await decode(bytes);
        const target = format === 'same' ? type : format;
        const [w, h] = fitted(image.width, image.height, { maxWidth, maxHeight, scale });
        if (w !== image.width || h !== image.height) image = await resize(image, w, h);
        if (target === 'jpeg') image = flatten(image, hexToRgba(background));
        const out = await encode(image, target, { quality, lossless });
        const name = `${path.parse(file).name}${outputDir ? '' : '-converted'}${EXT[target]}`;
        const saved = await write(outputDir ? path.join(resolve(outputDir), name) : path.join(path.dirname(resolve(file)), name), out, { overwrite });
        const change = Math.round((1 - out.length / bytes.length) * 100);
        lines.push(`Wrote ${saved}: ${w}x${h}, ${kb(bytes)} -> ${kb(out)} (${change >= 0 ? `${change}% smaller` : `${-change}% larger`})`);
      }
      return reply(lines.join('\n'));
    },
  );

  server.registerTool(
    'image_to_svg',
    {
      title: 'Image to SVG (vectorize)',
      description:
        'Traces a JPEG, PNG, WebP or AVIF into an SVG of filled paths (imagetracerjs). Best for logos, icons, drawings and scans with few colours. ' +
        'Presets: logo (8 colours), detailed (48), mono (black and white), gray, smooth.',
      inputSchema: {
        file: z.string(),
        preset: z.enum(Object.keys(PRESETS)).optional().describe('Default logo'),
        colors: z.number().int().min(2).max(64).optional().describe('Overrides the preset'),
        maxSide: z.number().int().min(100).max(4000).optional().describe('Longest side traced, in pixels (default 1000)'),
        output: z.string().optional().describe('Default: <name>.svg next to the input'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, preset = 'logo', colors, maxSide = 1000, output, overwrite }) => {
      let { image } = await decode(await read(file));
      const [w, h] = fitted(image.width, image.height, { maxWidth: maxSide, maxHeight: maxSide });
      if (w !== image.width || h !== image.height) image = await resize(image, w, h);
      const settings = { ...PRESETS[preset], ...(colors ? { colors } : {}) };
      const svg = ImageTracer.imagedataToSVG(image, { ...tracerOptions(settings), viewbox: true, desc: false });
      const bytes = new TextEncoder().encode(svg);
      const target = await write(output ?? besides(file, '', '.svg'), bytes, { overwrite });
      return reply(`Wrote ${target}, ${kb(bytes)}, ${(svg.match(/<path/g) ?? []).length} paths from ${w}x${h} pixels`);
    },
  );

  server.registerTool(
    'images_to_pdf',
    {
      title: 'Images to PDF',
      description:
        'Puts images into one PDF, one per page, in the order given: A4 or Letter (orientation from each image, or fixed) with a margin, or pages the size of each image. ' +
        'JPEG and PNG go in untouched; WebP and AVIF are converted to JPEG at quality 90.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        output: z.string().describe('PDF path'),
        pageSize: z.enum(['a4', 'letter', 'fit']).optional().describe('Default a4'),
        orientation: z.enum(['auto', 'portrait', 'landscape']).optional(),
        marginMM: z.number().min(0).max(50).optional().describe('Default 10'),
        title: z.string().optional(),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ files, output, pageSize = 'a4', orientation = 'auto', marginMM = 10, title, overwrite }) => {
      const doc = await PDFDocument.create();
      if (title) doc.setTitle(title);
      doc.setProducer('app.ionelul.com');
      const margin = (marginMM / 25.4) * 72;
      for (const file of files) {
        let bytes = await read(file);
        let type = sniff(bytes);
        if (type !== 'jpeg' && type !== 'png') {
          if (!DECODABLE.includes(type)) throw new Error(`${file}: use JPEG, PNG, WebP or AVIF`);
          bytes = await encode(flatten((await decode(bytes)).image), 'jpeg', { quality: 90 });
          type = 'jpeg';
        }
        const image = type === 'jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
        let pageW;
        let pageH;
        if (pageSize === 'fit') {
          // 96 px to the inch, like browsers.
          pageW = image.width * 0.75 + 2 * margin;
          pageH = image.height * 0.75 + 2 * margin;
        } else {
          const [short, long] = PAPER[pageSize];
          const landscape = orientation === 'landscape' || (orientation === 'auto' && image.width > image.height);
          [pageW, pageH] = landscape ? [long, short] : [short, long];
        }
        const k = Math.min((pageW - 2 * margin) / image.width, (pageH - 2 * margin) / image.height);
        const [w, h] = [image.width * k, image.height * k];
        doc.addPage([pageW, pageH]).drawImage(image, { x: (pageW - w) / 2, y: (pageH - h) / 2, width: w, height: h });
      }
      const pdf = await doc.save();
      const target = await write(output, pdf, { overwrite });
      return reply(`Wrote ${target}, ${files.length} page(s), ${kb(pdf)}`);
    },
  );
}
