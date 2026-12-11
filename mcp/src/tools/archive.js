import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { LEVELS, archiveKind, createZip, extract, gzip, safeEntryPath } from '../../../src/tools/archive.js';
import { besides, kb, read, resolve, write } from '../io.js';

/** Every file under `input` (a file or a folder), with its path inside the archive. */
async function collect(input) {
  const root = resolve(input);
  if (!(await stat(root)).isDirectory()) return [{ file: root, name: path.basename(root) }];
  const out = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) out.push({ file: full, name: path.join(path.basename(root), path.relative(root, full)).split(path.sep).join('/') });
    }
  };
  await walk(root);
  return out;
}

export function register(server) {
  server.registerTool(
    'archive_create',
    {
      title: 'Create a ZIP or GZIP archive',
      description:
        'Packs files and whole folders into one ZIP, or compresses a single file with GZIP. Photos, videos, PDFs and other already-compressed files are stored without recompressing.',
      inputSchema: {
        files: z.array(z.string()).min(1).describe('Files or folders; folders keep their structure'),
        output: z.string().optional().describe('Default: archive.zip next to the first input, or <file>.gz'),
        format: z.enum(['zip', 'gzip']).optional().describe('Default: zip'),
        level: z.enum(Object.keys(LEVELS)).optional().describe('ZIP compression; default: normal'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ files, output, format = 'zip', level = 'normal', overwrite = false }) => {
      const entries = (await Promise.all(files.map(collect))).flat();
      if (format === 'gzip' && entries.length !== 1) {
        return { isError: true, content: [{ type: 'text', text: `GZIP holds a single file, but ${entries.length} were given: use format "zip"` }] };
      }
      const inputs = await Promise.all(entries.map(async ({ file, name }) => ({ name, bytes: await read(file) })));
      const bytes = format === 'zip' ? await createZip(inputs, LEVELS[level]) : await gzip(inputs[0].bytes);
      const fallback = format === 'zip' ? path.join(path.dirname(entries[0]?.file ?? resolve(files[0])), 'archive.zip') : `${entries[0].file}.gz`;
      const target = await write(output ?? fallback, bytes, { overwrite });
      const total = inputs.reduce((sum, input) => sum + input.bytes.length, 0);
      const pct = total ? Math.round((1 - bytes.length / total) * 100) : 0;
      return {
        content: [{ type: 'text', text: `Wrote ${target}: ${inputs.length} file(s), ${kb({ length: total })} -> ${kb(bytes)} (${pct}% smaller)` }],
      };
    },
  );

  server.registerTool(
    'archive_extract',
    {
      title: 'Extract a ZIP or GZIP archive',
      description:
        'Extracts every file from a ZIP, GZ or TGZ archive into a folder, keeping the folder structure. Entries that would land outside that folder (../ paths) are skipped.',
      inputSchema: {
        file: z.string(),
        outputDir: z.string().optional().describe('Default: a folder named after the archive, next to it'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ file, outputDir, overwrite = false }) => {
      const source = resolve(file);
      const bytes = await read(source);
      const entries = await extract(bytes, path.basename(source));
      // A ZIP gets its own folder; a single GZIP-ed file lands next to the archive.
      const fallback = archiveKind(bytes) === 'zip' ? besides(source, '', '') : path.dirname(source);
      const dir = outputDir ? resolve(outputDir) : fallback;
      const lines = [];
      for (const entry of entries) {
        const safe = safeEntryPath(entry.name);
        if (!safe) {
          lines.push(`Skipped ${entry.name}: it points outside the output folder`);
          continue;
        }
        lines.push(`Wrote ${await write(path.join(dir, safe), entry.bytes, { overwrite })} (${kb(entry.bytes)})`);
      }
      return { content: [{ type: 'text', text: `${entries.length} file(s) from ${source}:\n${lines.join('\n')}` }] };
    },
  );
}
