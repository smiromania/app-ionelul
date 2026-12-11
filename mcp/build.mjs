/**
 * Bundles the server and the app's tool modules (src/tools) into one file.
 * The modules are written for the browser, so the bundle swaps the few
 * browser-only pieces for Node versions (see src/shims).
 */
import { readFileSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const shim = (name) => path.join(here, 'src/shims', name);

// Imports resolved from src/tools, by the path they name.
const REPLACED = {
  'pdf/render': shim('render.js'),
  'pdf/ocr': shim('ocr.js'),
};

// Packages installed into the cache on first use get the version the build was tested with.
// Some packages don't export their package.json, so it is read from the first node_modules that has it.
const installedPackage = (name) => {
  for (const dir of createRequire(path.join(here, 'package.json')).resolve.paths(name)) {
    try {
      return JSON.parse(readFileSync(path.join(dir, name, 'package.json'), 'utf8'));
    } catch {
      // not installed here; try the next folder up
    }
  }
  throw new Error(`${name} is not installed`);
};
const transformers = installedPackage('@huggingface/transformers');
// One process can load only one libonnxruntime.so on Linux: upscaling must use the ONNX Runtime that Transformers.js brings.
const ortNode = transformers.dependencies['onnxruntime-node'];
if (installedPackage('onnxruntime-node').version !== ortNode) {
  throw new Error(`mcp/package.json must pin onnxruntime-node to ${ortNode}, the version @huggingface/transformers@${transformers.version} uses`);
}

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

const { metafile } = await build({
  entryPoints: [path.join(here, 'src/index.js')],
  outfile: path.join(here, 'dist/index.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  // pdf.js loads its worker and data files from its own package folder.
  external: ['pdfjs-dist', 'bwip-js', 'zxing-wasm', '@jsquash/*', 'tesseract.js', 'onnxruntime-node', '@huggingface/transformers', 'mediabunny', '@shiguredo/rnnoise-wasm'],
  banner: { js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
  // npm_package_version is unset under npx, so the version is baked in.
  define: {
    __VERSION__: JSON.stringify(JSON.parse(await readFile(path.join(here, 'package.json'), 'utf8')).version),
    __ORT_NODE_VERSION__: JSON.stringify(ortNode),
    __TRANSFORMERS_VERSION__: JSON.stringify(transformers.version),
  },
  loader: { '.txt': 'text' },
  plugins: [nodeVersions],
  // Readable output: registries and scanners flag minified code.
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
});

// The bundled code keeps its licenses in dist/THIRD-PARTY-NOTICES.txt instead of inline comments.
const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;
const bundled = new Map();
const assets = new Set();
for (const input of Object.keys(metafile.inputs)) {
  const at = input.lastIndexOf('node_modules/');
  if (at >= 0) {
    const [scope, name] = input.slice(at + 13).split('/');
    const dir = path.resolve(here, input.slice(0, at + 13) + (scope.startsWith('@') ? `${scope}/${name}` : scope));
    bundled.set(dir.slice(dir.lastIndexOf('node_modules/') + 13), dir);
  } else if (input.includes('IBMPlexSans')) assets.add('font');
  else if (input.includes('eff-large-wordlist')) assets.add('wordlist');
}
const MIT = (holder) => `Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
const sections = [];
for (const [name, dir] of [...bundled].sort(([a], [b]) => a.localeCompare(b))) {
  const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
  const files = (await readdir(dir)).filter((f) => LICENSE_FILE.test(f)).sort();
  const texts = await Promise.all(files.map((f) => readFile(path.join(dir, f), 'utf8')));
  // A few MIT packages ship without the file; their package.json names the license and author.
  if (!texts.length && pkg.license === 'MIT') texts.push(MIT(pkg.author?.name ?? pkg.author));
  if (!texts.length) throw new Error(`No license text for ${name}`);
  sections.push(`${name}@${pkg.version} (${pkg.license})\n\n${texts.map((t) => t.trim()).join('\n\n')}`);
}
if (assets.has('font')) {
  sections.push(`IBM Plex Sans (OFL-1.1)\n\n${(await readFile(path.join(here, '../src/assets/fonts/IBMPlexSans-LICENSE.txt'), 'utf8')).trim()}`);
}
if (assets.has('wordlist')) {
  sections.push('EFF Large Wordlist (CC-BY-3.0-US)\n\nWordlist by the Electronic Frontier Foundation, https://www.eff.org/dice,\nlicensed under CC BY 3.0 US: https://creativecommons.org/licenses/by/3.0/us/');
}
await writeFile(
  path.join(here, 'dist/THIRD-PARTY-NOTICES.txt'),
  `app-ionelul-mcp bundles the following third-party software and data.\n\n${sections.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`,
);
