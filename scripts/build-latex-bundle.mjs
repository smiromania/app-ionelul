/**
 * Builds the in-browser LaTeX engine for the CV maker into public/latex/.
 *
 *   node scripts/build-latex-bundle.mjs <wasmtex-assets-dir>
 *
 * <wasmtex-assets-dir> is the unpacked wasmtex-assets-<version>.tar.gz from
 * https://github.com/bofeizhu/wasmtex/releases (tag assets-v<version>, the
 * version of the installed `wasmtex` package), checked with `shasum -a 256 -c SHA256SUMS`.
 *
 * Its TeX Live data is ~550 MB, far too much to serve. This script runs the
 * engine in Node with all of it, typesets the CV templates and a probe that
 * loads the packages people use in CVs, records every file TeX opens, and
 * repacks just those (plus the fonts below) into one small LZ4 data bundle.
 * It then typesets everything again from the small bundle to prove nothing is
 * missing.
 *
 * Output (committed, ~20 MB): the engine (busytex.js, busytex.wasm.gz), the
 * TeX files (cv.js, cv.data.gz), the wasmtex worker and LICENSES.json in public/latex/, and the
 * manifest src/tools/cv/engine.js boots from in src/tools/cv/latex-assets.json.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { ACCENTS, TEMPLATES, cvToLatex } from '../src/tools/cv/latex.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'latex');
const MANIFEST = join(ROOT, 'src', 'tools', 'cv', 'latex-assets.json');
const MAX_FILE = 25 * 1024 * 1024;
const PROJECT = '/home/web_user/project_dir';
const FORMAT = '/texlive/texmf-dist/texmf-var/web2c/xetex/xelatex.fmt';
const ENV = {
  TEXMFDIST: '/texlive/texmf-dist:/texmf/texmf-dist',
  TEXMFVAR: '/texlive/texmf-dist/texmf-var',
  TEXMFCNF: '/texlive/texmf-dist/web2c',
  TEXMFLOG: '/tmp/texmf.log',
  FONTCONFIG_PATH: '/texlive',
};

/** Fontconfig opens every font while it scans, so fonts are picked here instead of from the record. */
const FONTS = [
  /\/opentype\/public\/libertine\/Lin(Libertine_(R|RB|RI|RBI)|Biolinum_(R|RB|RI|RBO))\.otf$/,
  /\/opentype\/public\/fontawesome5\//,
  // fontspec loads Latin Modern before \setmainfont; \texttt uses LM Mono.
  /\/opentype\/public\/lm\/(lmroman10-(regular|bold|italic|bolditalic)|lmromancaps10-regular|lmmono(lt)?10-(regular|italic|bold))\.otf$/,
  /\/type1\/public\/amsfonts\/(cm|symbols)\//,
];
const FONT_DIR = /\/fonts\/(opentype|truetype|type1)\//;
/** Read at start-up or by kpathsea without always showing in the record. */
const ALWAYS = /^\/(bin\/|etc\/|texlive\/[^/]+$|texlive\/texmf-dist\/web2c\/|texlive\/texmf-dist\/texmf-(var|config)\/(web2c\/xetex|fonts\/map|tex\/generic\/config)\/)/;

const PROBE = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage{fontspec}
\setmainfont{LinLibertine_R.otf}[BoldFont=LinLibertine_RB.otf,ItalicFont=LinLibertine_RI.otf,BoldItalicFont=LinLibertine_RBI.otf]
\setsansfont{LinBiolinum_R.otf}[BoldFont=LinBiolinum_RB.otf,ItalicFont=LinBiolinum_RI.otf,BoldItalicFont=LinBiolinum_RBO.otf]
\usepackage[margin=2cm]{geometry}
\usepackage[dvipsnames,svgnames]{xcolor}
\usepackage{enumitem,titlesec,tabularx,array,multicol,paracol,ragged2e,parskip,fancyhdr,graphicx,booktabs,fontawesome5,amsmath,amssymb,etoolbox,calc,ifthen,xparse}
\usepackage[hidelinks]{hyperref}
\titleformat{\section}{\Large\scshape\raggedright}{}{0em}{}[\titlerule]
\pagestyle{fancy}
\begin{document}
\section{Test \faGithub\ \faLinkedin\ \faEnvelope\ \faPhone\ \faMapMarker*}
\textsf{Sans \textbf{b} \textit{i} \textbf{\textit{bi}}} \textbf{b \textit{bi}} \textit{i} \textsc{Small Caps} $x^2+\alpha\cdot\sum_i y_i \leqslant \mathbb{R}$ \texttt{mono \textbf{b} \textit{i}}
\begin{tabularx}{\linewidth}{lX}\toprule a & b \\ \bottomrule\end{tabularx}
\begin{multicols}{2} one \columnbreak two \end{multicols}
\begin{paracol}{2} left \switchcolumn right \end{paracol}
\begin{itemize}[noitemsep] \item x \end{itemize}
\begin{enumerate} \item y \end{enumerate}
\textcolor{NavyBlue}{blue} \faStar\faStar[regular] \small\footnotesize\large\Large\LARGE\huge\Huge
\end{document}
`;

const SAMPLE = {
  name: 'Ștefan Țărănescu Олена Ґ',
  headline: 'QA & Developer',
  email: 'a_b@example.com',
  phone: '+40 712 345 678',
  location: 'București',
  website: 'example.com/~a',
  linkedin: 'linkedin.com/in/a',
  github: 'github.com/a',
  summary: 'àâçéèêëîïôûùüÿœæ ß äöü ąćęłńóśźż ğış İ őű čďěňřšťůž ñ ¿¡ ãõ € © ° – — „“ 100% #1 $5 {x} ^ _ ~ \\ < > Ελληνικά',
  experience: [{ role: 'Lead', org: 'Firma', location: 'Cluj', start: '2021', end: '', details: '- One\n- Two' }],
  education: [{ degree: 'BSc', school: 'Uni', location: '', start: '2012', end: '2016', details: '' }],
  skills: [{ label: 'Test', items: 'Playwright' }],
  languages: [{ language: 'Română', level: 'C2' }],
  projects: [{ project: 'Proiect', tech: 'React', link: 'github.com/a/b', details: 'Una\nDouă' }],
  awards: [{ award: 'Locul 1', issuer: 'CTF', date: '2025', details: 'Descriere' }],
};
const LABELS = { summary: 'Summary', experience: 'Experience', education: 'Education', skills: 'Skills', languages: 'Languages', projects: 'Projects', awards: 'Awards', present: 'present' };

function documents() {
  const docs = { probe: PROBE };
  for (const template of TEMPLATES) docs[template] = cvToLatex({ ...SAMPLE, template, accent: ACCENTS[1] }, LABELS);
  return docs;
}

/** A fresh engine with `bundles` (paths to Emscripten data-package scripts) mounted; records opened files. */
async function boot(assetsDir, bundles) {
  const require = createRequire(import.meta.url);
  globalThis.require = require;
  // Loaded as CommonJS by hand: under this package's "type": "module" require() would treat it as ESM.
  const enginePath = join(assetsDir, 'busytex.js');
  const loader = { exports: {} };
  new Function('module', 'exports', 'require', '__filename', '__dirname', await readFile(enginePath, 'utf8'))(loader, loader.exports, require, enginePath, assetsDir);
  const busytex = loader.exports;
  const opened = new Set();
  const log = [];
  const mod = {
    thisProgram: '/bin/busytex',
    noInitialRun: true,
    locateFile: (name) => join(assetsDir, name),
    print: (text) => log.push(text),
    printErr: (text) => log.push(text),
    preRun: [() => Object.assign(mod.ENV, ENV)],
  };
  for (const bundle of bundles) {
    globalThis.BusytexPipeline = mod;
    vm.runInThisContext(await readFile(bundle, 'utf8'), { filename: bundle });
  }
  const engine = await busytex(mod);
  const open = engine.FS.open;
  engine.FS.open = function (path, ...rest) {
    const stream = open.call(this, path, ...rest);
    opened.add(stream.path ?? String(path));
    return stream;
  };
  return { engine, opened, log };
}

function call(engine, args) {
  try {
    return engine.callMain(args);
  } catch (error) {
    if (typeof error?.status === 'number') return error.status;
    throw error;
  }
}

/** Typesets every document in a fresh engine each (as callMain leaves state behind); returns the files read. */
async function typesetAll(assetsDir, bundles) {
  const read = new Set();
  for (const [name, source] of Object.entries(documents())) {
    const { engine, opened, log } = await boot(assetsDir, bundles);
    const FS = engine.FS;
    FS.mkdirTree(PROJECT);
    FS.writeFile(`${PROJECT}/main.tex`, source);
    FS.chdir(PROJECT);
    const tex = call(engine, ['xelatex', '--no-shell-escape', '--interaction=nonstopmode', '--halt-on-error', '--no-pdf', '--fmt', FORMAT, 'main.tex']);
    const pdf = tex === 0 ? call(engine, ['xdvipdfmx', '-o', 'main.pdf', 'main.xdv']) : -1;
    const problems = log.filter((line) => /^!|not found|could not locate|failed to (load|read)|cannot (find|open)/i.test(line) && !/ToUnicode CMap/.test(line));
    let size = 0;
    try {
      size = FS.stat(`${PROJECT}/main.pdf`).size;
    } catch {
      // No PDF: reported below.
    }
    if (tex !== 0 || pdf !== 0 || !size || problems.length) {
      throw new Error(`"${name}" failed (xelatex ${tex}, xdvipdfmx ${pdf}, ${size} bytes):\n${problems.join('\n') || log.slice(-30).join('\n')}`);
    }
    console.log(`  ${name}: ok, ${size} byte PDF`);
    for (const path of opened) read.add(path);
  }
  return read;
}

/** Every file a mounted data package holds, by its metadata. */
async function packageFiles(bundleJs) {
  const source = await readFile(bundleJs, 'utf8');
  const json = source.match(/loadPackage\((\{"files": .*?"remote_package_size": \d+\})\)/s)[1];
  return JSON.parse(json).files.map((file) => file.filename);
}

/** kpathsea's ls-R for `root`, listing only the files we ship. */
function lsR(root, paths) {
  const dirs = new Map([['', new Set()]]);
  for (const path of paths) {
    if (!path.startsWith(`${root}/`)) continue;
    const parts = path.slice(root.length + 1).split('/');
    for (let i = 0; i < parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      if (!dirs.has(dir)) dirs.set(dir, new Set());
      dirs.get(dir).add(parts[i]);
    }
  }
  const blocks = [...dirs.keys()].sort().map((dir) => `./${dir}:\n${[...dirs.get(dir)].sort().join('\n')}\n`);
  return `% ls-R -- filename database for kpathsea; do not change this line.\n${blocks.join('\n')}`;
}

/** An Emscripten file_packager script for LZ4 data, matching what busytex.js expects. */
function packageScript(name, files, compressed) {
  const { data, ...rest } = compressed;
  const dirs = [...new Set(files.flatMap((file) => {
    const parts = file.filename.split('/').slice(1, -1);
    return parts.map((_, i) => '/' + parts.slice(0, i + 1).join('/'));
  }))].sort();
  return `// Generated by scripts/build-latex-bundle.mjs. TeX Live files for the CV maker.
(function () {
  var Module = typeof BusytexPipeline !== 'undefined' ? BusytexPipeline : {};
  var metadata = ${JSON.stringify({ files, remote_package_size: data.length })};
  var compressedData = ${JSON.stringify({ ...rest, data: null })};
  var url = Module.locateFile ? Module.locateFile('${name}.data', '') : '${name}.data';
  var fetched = null, onFetched = null;
  function loaded(buffer) {
    if (onFetched) onFetched(buffer);
    else fetched = buffer;
  }
  if (typeof XMLHttpRequest === 'undefined') {
    // Node, for the build check.
    var bytes = require('fs').readFileSync(url);
    loaded(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  } else {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.onload = function () {
      if (xhr.status !== 200 && xhr.status !== 0) throw new Error('could not load ' + url + ': ' + xhr.status);
      loaded(xhr.response);
    };
    xhr.onerror = function () { throw new Error('could not load ' + url); };
    xhr.send(null);
  }
  function mount(buffer) {
    ${JSON.stringify(dirs)}.forEach(function (dir) {
      var i = dir.lastIndexOf('/');
      Module.FS_createPath(dir.slice(0, i) || '/', dir.slice(i + 1), true, true);
    });
    compressedData.data = new Uint8Array(buffer);
    Module.LZ4.loadPackage({ metadata: metadata, compressedData: compressedData }, false);
    Module.removeRunDependency('datafile_${name}');
  }
  function run() {
    Module.addRunDependency('datafile_${name}');
    if (fetched) mount(fetched);
    else onFetched = mount;
  }
  if (Module.calledRun) run();
  else (Module.preRun = Module.preRun || []).push(run);
})();
`;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function main() {
  const assetsDir = process.argv[2] && resolve(process.argv[2]);
  if (!assetsDir) {
    console.error('usage: node scripts/build-latex-bundle.mjs <unpacked wasmtex-assets dir>');
    process.exit(1);
  }
  const manifest = JSON.parse(await readFile(join(assetsDir, 'manifest.json'), 'utf8'));
  const installed = JSON.parse(await readFile(join(ROOT, 'node_modules', 'wasmtex', 'package.json'), 'utf8')).version;
  if (manifest.version !== installed) throw new Error(`assets are ${manifest.version}, the wasmtex package is ${installed}`);

  console.log('typesetting with the full TeX Live data...');
  const full = ['core.js', 'academic.js'].map((file) => join(assetsDir, file));
  const opened = await typesetAll(assetsDir, full);

  const available = new Set((await Promise.all(full.map(packageFiles))).flat());
  const keep = [...available].filter((path) => {
    if (/\/ls-R$/.test(path) || /\/pdftex\//.test(path)) return false;
    if (FONT_DIR.test(path)) return FONTS.some((font) => font.test(path));
    return opened.has(path) || ALWAYS.test(path);
  });

  // Read the kept files out of a full engine, then add fresh ls-R databases.
  const { engine } = await boot(assetsDir, full);
  const files = keep.sort().map((path) => ({ path, bytes: engine.FS.readFile(path) }));
  for (const root of ['/texlive/texmf-dist', '/texlive/texmf-dist/texmf-var', '/texlive/texmf-dist/texmf-config']) {
    const inside = keep.filter((path) => path.startsWith(`${root}/`) && (root !== '/texlive/texmf-dist' || !/\/texmf-(var|config)\//.test(path)));
    files.push({ path: `${root}/ls-R`, bytes: new TextEncoder().encode(lsR(root, inside)) });
  }

  let offset = 0;
  const metadata = files.map(({ path, bytes }) => ({ filename: path, start: offset, end: (offset += bytes.length) }));
  const joined = new Uint8Array(offset);
  for (let i = 0; i < files.length; i++) joined.set(files[i].bytes, metadata[i].start);
  engine.LZ4.init();
  const compressed = engine.LZ4.codec.compressPackage(joined.buffer);
  const data = compressed.data;
  console.log(`kept ${files.length} files, ${(offset / 1e6).toFixed(1)} MB, ${(data.length / 1e6).toFixed(1)} MB compressed`);

  const engineJs = await readFile(join(assetsDir, 'busytex.js'));
  const wasm = await readFile(join(assetsDir, 'busytex.wasm'));
  const bundleJs = Buffer.from(packageScript('cv', metadata, compressed));

  console.log('typesetting again with only the kept files...');
  const check = await mkdtemp(join(tmpdir(), 'latex-check-'));
  try {
    await writeFile(join(check, 'busytex.js'), engineJs);
    await writeFile(join(check, 'busytex.wasm'), wasm);
    await writeFile(join(check, 'cv.js'), bundleJs);
    await writeFile(join(check, 'cv.data'), data);
    await typesetAll(check, [join(check, 'cv.js')]);
  } finally {
    await rm(check, { recursive: true, force: true });
  }

  // Content-hashed names, so the files can be cached for good. The engine and
  // data are gzipped here and unpacked by the browser, whatever the host does.
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const assets = [];
  for (const [path, role, bytes, gzip] of [
    ['busytex.js', 'engine-js', engineJs, false],
    ['busytex.wasm', 'engine-wasm', wasm, true],
    ['cv.js', 'bundle-js', bundleJs, false],
    ['cv.data', 'bundle-data', data, true],
  ]) {
    const hash = sha256(bytes);
    const dot = path.lastIndexOf('.');
    const file = `${path.slice(0, dot)}-${hash.slice(0, 10)}${path.slice(dot)}${gzip ? '.gz' : ''}`;
    const body = gzip ? gzipSync(bytes, { level: 9 }) : bytes;
    if (body.length > MAX_FILE) throw new Error(`${file} is ${body.length} bytes, over the host's per-file limit`);
    await writeFile(join(OUT, file), body);
    assets.push({ path, file, bytes: bytes.length, download: body.length, sha256: hash, role, ...(gzip ? { gzip } : {}) });
  }
  await writeFile(join(OUT, 'LICENSES.json'), await readFile(join(assetsDir, 'licenses.json')));
  // The package does not export its worker, so it ships here, matched to these assets.
  const worker = await readFile(join(ROOT, 'node_modules', 'wasmtex', 'dist', 'worker.js'));
  const workerFile = `worker-${sha256(worker).slice(0, 10)}.js`;
  await writeFile(join(OUT, workerFile), worker);
  const out = {
    schemaVersion: 2,
    version: manifest.version,
    texliveSnapshot: manifest.texliveSnapshot,
    engines: manifest.engines,
    bundles: [{ name: 'cv', files: ['cv.data', 'cv.js'], bytes: data.length }],
    worker: workerFile,
    assets,
  };
  await writeFile(MANIFEST, JSON.stringify(out, null, 2) + '\n');
  const total = assets.reduce((sum, asset) => sum + asset.download, 0);
  console.log(`wrote ${OUT} and ${MANIFEST} (${(total / 1e6).toFixed(1)} MB to download)`);
}

await main();
