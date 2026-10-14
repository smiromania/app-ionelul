/**
 * Bundles the server and the app's tool modules (src/tools) into one file.
 * The modules are written for the browser, so the bundle swaps the few
 * browser-only pieces for Node versions (see src/shims).
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const shim = (name) => path.join(here, 'src/shims', name);

// Imports resolved from src/tools, by the path they name.
const REPLACED = {
  'pdf/render': shim('render.js'),
  'pdf/ocr': shim('ocr.js'),
};

const LOCALES = path.join(here, '../src/i18n/locales');

const nodeVersions = {
  name: 'node-versions',
  setup(b) {
    // The app loads bwip-js's browser build; Node gets its own (same API plus PNG buffers).
    b.onResolve({ filter: /^bwip-js\/browser$/ }, () => ({ path: 'bwip-js/node', external: true }));
    // Only the CV section titles of each locale, not the whole message files.
    // Likewise only the invoice PDF labels, the anonymizer's replacement words and the deadline steps.
    const labels = {
      'cv-labels': (m) => m.cvMaker.tex,
      'invoice-labels': (m) => m.invoiceMaker.pdf,
      'anonymizer-labels': (m) => m.anonymizer.labels,
      'deadline-labels': (m) => ({ steps: m.deadlines.steps, reasons: m.deadlines.reasons, unitNouns: m.deadlines.unitNouns, notes: m.deadlines.notes }),
    };
    b.onResolve({ filter: /^(cv|invoice|anonymizer|deadline)-labels$/ }, (args) => ({ path: args.path, namespace: 'labels' }));
    b.onLoad({ filter: /.*/, namespace: 'labels' }, async (args) => {
      const out = {};
      for (const file of (await readdir(LOCALES)).sort()) {
        const { default: messages } = await import(pathToFileURL(path.join(LOCALES, file)));
        out[path.basename(file, '.js')] = labels[args.path](messages);
      }
      return { contents: JSON.stringify(out), loader: 'json' };
    });
    // Vite's `?url` font imports become data: URLs, which Node's fetch reads.
    b.onResolve({ filter: /\.ttf\?url$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.replace(/\?url$/, '')),
      namespace: 'font-url',
    }));
    b.onLoad({ filter: /.*/, namespace: 'font-url' }, async (args) => ({
      contents: `export default "data:font/ttf;base64,${(await readFile(args.path)).toString('base64')}";`,
      loader: 'js',
    }));
    b.onResolve({ filter: /^\.\.?\// }, (args) => {
      const target = path.resolve(args.resolveDir, args.path);
      const hit = Object.entries(REPLACED).find(([suffix]) => target.endsWith(path.join('src/tools', suffix)));
      return hit ? { path: hit[1] } : undefined;
    });
  },
};

await build({
  entryPoints: [path.join(here, 'src/index.js')],
  outfile: path.join(here, 'dist/index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // pdf.js loads its worker and data files from its own package folder.
  external: ['pdfjs-dist', '@modelcontextprotocol/sdk', 'zod', 'bwip-js', 'zxing-wasm', '@jsquash/*', 'tesseract.js', 'onnxruntime-node', 'mediabunny', '@shiguredo/rnnoise-wasm'],
  banner: { js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
  // npm_package_version is unset under npx, so the version is baked in.
  define: { __VERSION__: JSON.stringify(JSON.parse(await readFile(path.join(here, 'package.json'), 'utf8')).version) },
  loader: { '.txt': 'text' },
  plugins: [nodeVersions],
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
