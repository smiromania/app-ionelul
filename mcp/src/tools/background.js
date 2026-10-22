import path from 'node:path';
import { z } from 'zod';
import { subjectBounds } from '../../../src/tools/background-remover/compose.js';
import { decode, encode, flatten, resize } from '../images.js';
import { besides, kb, read, resolve, write } from '../io.js';
import { hexToRgba } from '../png.js';
import { pipeline, transformers } from '../transformers.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const EXT = { png: '.png', webp: '.webp', avif: '.avif', jpeg: '.jpg' };
// Same model, weights and input size as the web app (see its worker).
const MODEL = 'onnx-community/ormbg-ONNX';
const MODEL_INPUT = 1024;
const MAX_MEGAPIXELS = 50;

export function register(server) {
  server.registerTool(
    'image_remove_background',
    {
      title: 'Remove the background of a photo',
      description:
        'Cuts the subject (people, products, animals, objects) out of a JPEG, PNG, WebP, AVIF or JPEG XL photo with the ormbg AI model, on this machine. ' +
        'Writes a transparent PNG, WebP or AVIF, or the subject on a new colour; can crop to the subject. ' +
        'The first call installs Transformers.js with ONNX Runtime (about 450 MB) and downloads the model (45 MB) into the cache.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        background: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i, 'a hex colour such as #ffffff')
          .optional()
          .describe('Fill behind the subject (default transparent)'),
        crop: z.boolean().optional().describe('Trim to the subject (default false)'),
        format: z.enum(['png', 'webp', 'avif', 'jpeg']).optional().describe('Default png; jpeg needs a background'),
        quality: z.number().int().min(1).max(100).optional().describe('webp, avif and jpeg (default 90)'),
        outputDir: z.string().optional().describe('Default: <name>-no-bg.<ext> next to each input'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ files, background, crop = false, format = 'png', quality = 90, outputDir, overwrite }) => {
      if (format === 'jpeg' && !background) throw new Error('JPEG has no transparency: pass a background colour or use png, webp or avif');
      const [{ RawImage }, segmenter] = await Promise.all([
        transformers(),
        // The 8-bit weights, as on the app's CPU path.
        pipeline('image-segmentation', MODEL, { dtype: 'q8' }),
      ]);
      const lines = [];
      for (const file of files) {
        const { image } = await decode(await read(file));
        const { width, height } = image;
        if (width * height > MAX_MEGAPIXELS * 1e6) {
          lines.push(`Skipped ${file}: ${width}x${height} passes ${MAX_MEGAPIXELS} megapixels`);
          continue;
        }
        const input = await resize(image, MODEL_INPUT, MODEL_INPUT);
        const [{ mask }] = await segmenter(new RawImage(input.data, MODEL_INPUT, MODEL_INPUT, 4));

        // The mask is scaled as an alpha channel, which the resizer keeps linear.
        const small = new globalThis.ImageData(new Uint8ClampedArray(mask.width * mask.height * 4).fill(255), mask.width, mask.height);
        for (let i = 0; i < mask.data.length; i++) small.data[i * 4 + 3] = mask.data[i];
        const big = await resize(small, width, height);
        let out = new globalThis.ImageData(new Uint8ClampedArray(image.data), width, height);
        const alpha = new Uint8ClampedArray(width * height);
        for (let i = 0; i < alpha.length; i++) {
          alpha[i] = Math.min(image.data[i * 4 + 3], big.data[i * 4 + 3]);
          out.data[i * 4 + 3] = alpha[i];
        }

        if (crop) {
          const box = subjectBounds(alpha, width, height);
          if (!box) {
            lines.push(`Skipped ${file}: no subject found`);
            continue;
          }
          const cropped = new globalThis.ImageData(new Uint8ClampedArray(box.width * box.height * 4), box.width, box.height);
          for (let y = 0; y < box.height; y++) {
            const from = ((box.y + y) * width + box.x) * 4;
            cropped.data.set(out.data.subarray(from, from + box.width * 4), y * box.width * 4);
          }
          out = cropped;
        }
        if (background) out = flatten(out, hexToRgba(background));

        const bytes = await encode(out, format, { quality });
        const name = `${path.parse(file).name}-no-bg${EXT[format]}`;
        const destination = outputDir ? path.join(resolve(outputDir), name) : besides(file, '-no-bg', EXT[format]);
        const written = await write(destination, bytes, { overwrite });
        const kept = Math.round((100 * alpha.reduce((sum, a) => sum + (a > 127 ? 1 : 0), 0)) / alpha.length);
        lines.push(`Wrote ${written}: ${out.width}x${out.height}, ${kb(bytes)}, subject ${kept}% of the photo`);
      }
      return reply(lines.join('\n'));
    },
  );
}
