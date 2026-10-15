import path from 'node:path';
import { z } from 'zod';
import { ENCODABLE, decode, encode, resize } from '../images.js';
import { besides, kb, read, resolve, write } from '../io.js';
import { SCALE, upscaler } from '../upscale.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const EXT = { jpeg: '.jpg', png: '.png', webp: '.webp', avif: '.avif', jxl: '.jxl' };
/** Results above this many pixels would not fit comfortably in memory. */
const MAX_OUTPUT_PIXELS = 64_000_000;

export function register(server) {
  server.registerTool(
    'image_upscale',
    {
      title: 'AI image upscaling',
      description:
        'Enlarges JPEG, PNG, WebP, AVIF or JPEG XL images 2x or 4x with Real-ESRGAN (AI that restores detail), on this machine. ' +
        'Transparency is kept. The first call installs ONNX Runtime (about 113 MB) and downloads the model (5 MB) into the cache.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        scale: z.union([z.literal(2), z.literal(4)]).optional().describe('Default 2'),
        model: z.enum(['general', 'anime']).optional().describe('general for photos (default), anime for drawings, cartoons and anime (faster)'),
        format: z.enum([...ENCODABLE, 'same']).optional().describe('Default same as the input'),
        quality: z.number().int().min(1).max(100).optional().describe('Lossy formats (default 90)'),
        outputDir: z.string().optional().describe('Default: <name>-<scale>x.<ext> next to each input'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ files, scale = 2, model = 'general', format = 'same', quality = 90, outputDir, overwrite }) => {
      const ai = await upscaler(model);
      const lines = [];
      for (const file of files) {
        const { image, type } = await decode(await read(file));
        const { width, height, data } = image;
        if (width * height * scale * scale > MAX_OUTPUT_PIXELS) {
          lines.push(`Skipped ${file}: ${width}x${height} at ${scale}x passes ${MAX_OUTPUT_PIXELS / 1e6} megapixels`);
          continue;
        }
        const rgb = new Uint8Array(width * height * 3);
        let opaque = true;
        for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
          rgb[j] = data[i];
          rgb[j + 1] = data[i + 1];
          rgb[j + 2] = data[i + 2];
          if (data[i + 3] !== 255) opaque = false;
        }
        const big = await ai.run(width, height, rgb);
        const W = width * SCALE;
        const H = height * SCALE;
        let out = new globalThis.ImageData(new Uint8ClampedArray(W * H * 4), W, H);
        for (let i = 0, j = 0; j < big.length; i += 4, j += 3) {
          out.data[i] = big[j];
          out.data[i + 1] = big[j + 1];
          out.data[i + 2] = big[j + 2];
          out.data[i + 3] = 255;
        }
        // The model sees colour only; transparency is enlarged the classic way.
        if (!opaque) {
          const alpha = await resize(image, W, H);
          for (let i = 3; i < out.data.length; i += 4) out.data[i] = alpha.data[i];
        }
        if (scale !== SCALE) out = await resize(out, width * scale, height * scale);

        const target = format === 'same' ? type : format;
        const bytes = await encode(out, target, { quality });
        const name = `${path.parse(file).name}-${scale}x${EXT[target]}`;
        const destination = outputDir ? path.join(resolve(outputDir), name) : besides(file, `-${scale}x`, EXT[target]);
        const written = await write(destination, bytes, { overwrite });
        lines.push(`Wrote ${written}: ${width}x${height} -> ${out.width}x${out.height}, ${kb(bytes)}`);
      }
      return reply(lines.join('\n'));
    },
  );
}
