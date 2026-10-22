import path from 'node:path';
import { PDFDocument } from '@cantoo/pdf-lib';
import exifr from 'exifr';
import ImageTracer from 'imagetracerjs';
import { z } from 'zod';
import { extractPalette, formats } from '../../../src/tools/color.js';
import { SIZES, SNIPPET, buildIco, manifest } from '../../../src/tools/favicon/favicon.js';
import { DEFAULT_LOGO, FONTS, LAYOUTS, PRESETS as LOGO_PRESETS, SHAPES, buildLogo } from '../../../src/tools/logo/logo.js';
import { PRESETS, tracerOptions } from '../../../src/tools/vector/presets.js';
import { DECODABLE, ENCODABLE, decode, encode, flatten, resize, sniff } from '../images.js';
import { encodePng, hexToRgba } from '../png.js';
import { besides, kb, read, resolve, write } from '../io.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
// Colours go into SVG attributes as they are.
const HEX = z.string().regex(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i, 'a hex colour such as #2f6b1a');
const EXT = { jpeg: '.jpg', png: '.png', webp: '.webp', avif: '.avif', jxl: '.jxl' };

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
        'Re-encodes JPEG, PNG, WebP, AVIF and JPEG XL images with the Squoosh codecs (MozJPEG, OxiPNG, libwebp, libavif, libjxl): convert between formats, compress at a quality, ' +
        'and shrink to a maximum width/height or a percentage (Lanczos3, aspect kept, never enlarged). Metadata is not carried over.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        format: z.enum([...ENCODABLE, 'same']).optional().describe('Default same as the input'),
        quality: z.number().int().min(1).max(100).optional().describe('Lossy formats (default 80)'),
        lossless: z.boolean().optional().describe('WebP, AVIF and JPEG XL'),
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
        'Traces a JPEG, PNG, WebP, AVIF or JPEG XL into an SVG of filled paths (imagetracerjs). Best for logos, icons, drawings and scans with few colours. ' +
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
        'JPEG and PNG go in untouched; WebP, AVIF and JPEG XL are converted to JPEG at quality 90.',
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
          if (!DECODABLE.includes(type)) throw new Error(`${file}: use JPEG, PNG, WebP, AVIF or JPEG XL`);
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

  server.registerTool(
    'favicon_create',
    {
      title: 'Favicon pack from an image',
      description:
        'Makes the usual favicon set from a logo (JPEG, PNG, WebP, AVIF or JPEG XL): favicon.ico (16, 32, 48 px), 16/32 px PNGs, apple-touch-icon, the Android 192/512 icons and site.webmanifest, ' +
        'centred on a square with optional padding and background, plus the <link> tags to paste into <head>.',
      inputSchema: {
        file: z.string(),
        outputDir: z.string().describe('Folder for the files'),
        background: z.string().optional().describe('Hex fill behind the image (default transparent)'),
        paddingPercent: z.number().min(0).max(40).optional().describe('Space around the image (default 0)'),
        name: z.string().optional().describe('App name for the manifest'),
        themeColor: z.string().optional().describe('Manifest colour (default the background or #ffffff)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, outputDir, background, paddingPercent = 0, name = 'App', themeColor, overwrite }) => {
      const { image } = await decode(await read(file));
      const fill = background ? hexToRgba(background) : [0, 0, 0, 0];
      const enc = new TextEncoder();
      const written = [];
      const frames = [];
      const save = async (fileName, bytes) => written.push(await write(path.join(resolve(outputDir), fileName), bytes, { overwrite }));
      for (const { size, name: fileName } of SIZES) {
        const inner = Math.max(1, Math.round(size * (1 - (2 * paddingPercent) / 100)));
        const k = inner / Math.max(image.width, image.height);
        const [w, h] = [Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))];
        const scaled = await resize(image, w, h);
        const rgba = new Uint8Array(size * size * 4);
        for (let i = 0; i < size * size; i++) rgba.set(fill, i * 4);
        const [x0, y0] = [Math.floor((size - w) / 2), Math.floor((size - h) / 2)];
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const from = (y * w + x) * 4;
            const to = ((y + y0) * size + x + x0) * 4;
            const a = scaled.data[from + 3] / 255;
            for (let c = 0; c < 3; c++) rgba[to + c] = scaled.data[from + c] * a + rgba[to + c] * (1 - a);
            rgba[to + 3] = Math.max(rgba[to + 3], scaled.data[from + 3]);
          }
        }
        const png = encodePng(size, size, rgba);
        if (size !== 48) await save(fileName, png);
        if (size <= 48) frames.push({ size, bytes: png });
      }
      await save('favicon.ico', buildIco(frames));
      await save('site.webmanifest', enc.encode(manifest(name, themeColor ?? background ?? '#ffffff')));
      return reply(`Wrote ${written.length} files to ${resolve(outputDir)}:\n${written.map((f) => `  ${path.basename(f)}`).join('\n')}\n\nAdd to <head>:\n${SNIPPET}`);
    },
  );

  server.registerTool(
    'logo_create',
    {
      title: 'Simple logo as SVG',
      description:
        'Builds a text logo as SVG: a shape with initials (circle, rounded, square, hexagon, diamond, shield) beside or above the name and tagline, or the text alone. ' +
        `Colour presets: ${Object.keys(LOGO_PRESETS).join(', ')}; any colour can be overridden. The text uses common system fonts, so it may look slightly different on other machines.`,
      inputSchema: {
        name: z.string().min(1),
        tagline: z.string().optional(),
        letters: z.string().max(3).optional().describe('Mark inside the shape (default the initials of the name)'),
        layout: z.enum(LAYOUTS).optional().describe('Default stacked'),
        shape: z.enum(SHAPES).optional().describe('Default circle'),
        font: z.enum(Object.keys(FONTS)).optional().describe('Default sans'),
        bold: z.boolean().optional().describe('Default true'),
        letterSpacing: z.number().min(-10).max(50).optional().describe('Percent of the font size (default 0)'),
        preset: z.enum(Object.keys(LOGO_PRESETS)).optional().describe('Default forest'),
        shapeColor: HEX.optional(),
        shapeColor2: HEX.optional().describe('End of the gradient'),
        gradient: z.boolean().optional().describe('Default true'),
        markColor: HEX.optional(),
        textColor: HEX.optional(),
        taglineColor: HEX.optional(),
        background: HEX.optional().describe('Default transparent'),
        output: z.string().describe('.svg file'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ name, tagline = '', letters = '', layout = 'stacked', shape = 'circle', font = 'sans', bold = true, letterSpacing = 0, preset = 'forest', shapeColor, shapeColor2, gradient = true, markColor, textColor, taglineColor, background = '', output, overwrite }) => {
      const colors = { ...LOGO_PRESETS[preset] };
      for (const [key, value] of Object.entries({ shape: shapeColor, shape2: shapeColor2, markColor, textColor, taglineColor })) if (value) colors[key] = value;
      const { svg, width, height } = buildLogo({ ...DEFAULT_LOGO, ...colors, name, tagline, letters, layout, shapeKind: shape, font, bold, spacing: letterSpacing, gradient, background });
      const bytes = new TextEncoder().encode(svg);
      const target = await write(output, bytes, { overwrite });
      return reply(`Wrote ${target}: ${width}x${height} SVG, ${kb(bytes)}`);
    },
  );

  server.registerTool(
    'gif_create',
    {
      title: 'Animated GIF from images',
      description: 'Joins JPEG, PNG, WebP, AVIF or JPEG XL images into an animated GIF, in the order given, each fitted (or cropped to fill) on a frame of one size.',
      inputSchema: {
        files: z.array(z.string()).min(2),
        output: z.string().describe('.gif path'),
        width: z.number().int().min(16).max(2000).optional().describe('Default: the first image, at most 800 px wide'),
        height: z.number().int().min(16).max(2000).optional(),
        delayMs: z.number().int().min(20).max(60000).optional().describe('Time per frame (default 500)'),
        loop: z.boolean().optional().describe('Default true'),
        fit: z.enum(['contain', 'cover']).optional().describe('Default contain'),
        background: z.string().optional().describe('Hex, behind contained frames (default #ffffff)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ files, output, width, height, delayMs = 500, loop = true, fit = 'contain', background = '#ffffff', overwrite }) => {
      const { GIFEncoder, applyPalette, quantize } = await import('gifenc');
      const images = [];
      for (const file of files) images.push((await decode(await read(file))).image);
      const first = images[0];
      const W = width ?? Math.min(800, first.width);
      const H = height ?? Math.round((W * first.height) / first.width);
      const fill = hexToRgba(background);
      const gif = GIFEncoder();
      for (const image of images) {
        const k = fit === 'cover' ? Math.max(W / image.width, H / image.height) : Math.min(W / image.width, H / image.height);
        const [w, h] = [Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))];
        const scaled = await resize(image, w, h);
        const frame = new Uint8ClampedArray(W * H * 4);
        for (let i = 0; i < W * H; i++) frame.set(fill, i * 4);
        const [x0, y0] = [Math.round((W - w) / 2), Math.round((H - h) / 2)];
        for (let y = Math.max(0, -y0); y < Math.min(h, H - y0); y++) {
          for (let x = Math.max(0, -x0); x < Math.min(w, W - x0); x++) {
            const from = (y * w + x) * 4;
            const to = ((y + y0) * W + x + x0) * 4;
            const a = scaled.data[from + 3] / 255;
            for (let c = 0; c < 3; c++) frame[to + c] = scaled.data[from + c] * a + frame[to + c] * (1 - a);
            frame[to + 3] = 255;
          }
        }
        const palette = quantize(frame, 256);
        gif.writeFrame(applyPalette(frame, palette), W, H, { palette, delay: delayMs, repeat: loop ? 0 : -1 });
      }
      gif.finish();
      const bytes = gif.bytes();
      const target = await write(output, bytes, { overwrite });
      return reply(`Wrote ${target}, ${images.length} frames of ${W}x${H}, ${kb(bytes)}`);
    },
  );

  server.registerTool(
    'image_palette',
    {
      title: 'Colour palette of an image',
      description: 'The main colours of a JPEG, PNG, WebP, AVIF or JPEG XL image (k-means in OKLab, transparent pixels ignored), largest share first, as hex, RGB and OKLCH.',
      inputSchema: {
        file: z.string(),
        colors: z.number().int().min(2).max(16).optional().describe('Default 6'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ file, colors = 6 }) => {
      const { image } = await decode(await read(file));
      const palette = extractPalette(image, colors);
      if (!palette.length) return reply('The image is fully transparent');
      return reply(palette.map(({ color, share }) => {
        const f = formats(color);
        return `${f.hex}  ${Math.round(share * 100)}%  ${f.rgb}  ${f.oklch}`;
      }).join('\n'));
    },
  );

  server.registerTool(
    'image_metadata_read',
    {
      title: 'Read image metadata',
      description:
        'Shows what a photo reveals: GPS position (with a map link), camera and lens, date taken, author and copyright, software and exposure, from EXIF, XMP and IPTC in JPEG, PNG, WebP, HEIC, AVIF and TIFF. ' +
        'Use image_strip_metadata to remove it.',
      inputSchema: { file: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ file }) => {
      const bytes = await read(file);
      const data = await exifr.parse(bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: false, ihdr: false, jfif: false, mergeOutput: true }).catch(() => null);
      if (!data || !Object.keys(data).length) return reply('No metadata found');
      const lines = [];
      if (data.latitude != null && data.longitude != null) {
        lines.push(`GPS: ${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)} (https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=17/${data.latitude}/${data.longitude})`);
      }
      const show = (value) => (value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value));
      for (const [key, value] of Object.entries(data)) {
        if (['latitude', 'longitude'].includes(key) || value == null || value instanceof Uint8Array || (typeof value === 'object' && !(value instanceof Date) && !Array.isArray(value))) continue;
        lines.push(`${key}: ${show(value)}`);
      }
      return reply(lines.join('\n'));
    },
  );
}
