import { openAsBlob } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import exifr from 'exifr';
import { z } from 'zod';
import { ALGORITHMS, LENGTH_HINT, hashBlob, parseChecksumFile } from '../../../src/tools/checksum.js';
import { stripMetadata } from '../../../src/tools/metadata/strip.js';
import { besides, kb, read, resolve, write } from '../io.js';

export function register(server) {
  server.registerTool(
    'image_strip_metadata',
    {
      title: 'Remove image metadata',
      description:
        'Removes EXIF (GPS, camera, dates), XMP, IPTC and comments from JPEG, PNG and WebP without re-encoding: pixels stay byte for byte. Rotated photos keep only their orientation.',
      inputSchema: {
        files: z.array(z.string()).min(1),
        outputDir: z.string().optional().describe('Default: <name>-clean.<ext> next to each input'),
        inPlace: z.boolean().optional().describe('Overwrite the originals instead'),
      },
    },
    async ({ files, outputDir, inPlace = false }) => {
      const lines = [];
      for (const file of files) {
        const bytes = await read(file);
        const orientation = (await exifr.orientation(bytes).catch(() => null)) ?? 1;
        const clean = stripMetadata(bytes, { orientation });
        if (!clean) {
          lines.push(`Skipped ${file}: only JPEG, PNG and WebP are supported`);
          continue;
        }
        const target = inPlace ? resolve(file) : outputDir ? path.join(resolve(outputDir), path.basename(file)) : besides(file, '-clean');
        await write(target, clean, { overwrite: inPlace });
        lines.push(`Wrote ${target}: ${kb(bytes)} -> ${kb(clean)}`);
      }
      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'file_checksum',
    {
      title: 'File checksums',
      description:
        'Hashes files (streamed, so large files are fine) and optionally verifies them against an expected hash or a checksum file (sha256sum, md5sum or BSD format).',
      inputSchema: {
        files: z.array(z.string()).min(1),
        algorithms: z.array(z.enum(Object.keys(ALGORITHMS))).optional().describe('Default: sha256, or guessed from `expected`'),
        expected: z.string().optional().describe('Hash every file should match'),
        checksumFile: z.string().optional().describe('SHA256SUMS-style file to verify against, by file name'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ files, algorithms, expected, checksumFile }) => {
      const sums = checksumFile ? parseChecksumFile(await readFile(resolve(checksumFile), 'utf8')) : null;
      const wanted = expected?.trim().toLowerCase();
      const ids = algorithms ?? (wanted ? (LENGTH_HINT[wanted.length] ?? ['sha256']) : ['sha256']);
      const lines = [];
      for (const file of files) {
        const hashes = await hashBlob(await openAsBlob(resolve(file)), ids);
        const target = wanted ?? sums?.get(path.basename(file));
        const verdict = target ? (Object.values(hashes).includes(target) ? ' OK' : ' MISMATCH') : sums ? ' (not in checksum file)' : '';
        lines.push(`${file}${verdict}`, ...ids.map((id) => `  ${ALGORITHMS[id].label}: ${hashes[id]}`));
      }
      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );
}
