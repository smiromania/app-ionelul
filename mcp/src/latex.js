/**
 * XeLaTeX in Node, from the same trimmed TeX Live bundle the web app uses
 * (public/latex/, see scripts/build-latex-bundle.mjs). The files are fetched
 * once from the app, checked against the manifest's sha256 and cached; the
 * document itself never leaves this machine.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import manifest from '../../src/tools/cv/latex-assets.json';

/** Where the files come from: a URL or a local folder (e.g. the repo's public/latex). */
const SOURCE = process.env.IONELUL_LATEX_ASSETS ?? 'https://app.ionelul.com/latex/';
const CACHE = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'app-ionelul-mcp', 'latex');
const PROJECT = '/home/web_user/project_dir';
const FORMAT = '/texlive/texmf-dist/texmf-var/web2c/xetex/xelatex.fmt';
const ENV = {
  TEXMFDIST: '/texlive/texmf-dist:/texmf/texmf-dist',
  TEXMFVAR: '/texlive/texmf-dist/texmf-var',
  TEXMFCNF: '/texlive/texmf-dist/web2c',
  TEXMFLOG: '/tmp/texmf.log',
  FONTCONFIG_PATH: '/texlive',
};

async function download(file) {
  if (!/^https?:/.test(SOURCE)) return readFile(path.join(SOURCE, file));
  const response = await fetch(new URL(file, SOURCE));
  if (!response.ok) throw new Error(`Could not download the LaTeX engine (${file}: HTTP ${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

/** The asset unpacked in the cache, fetched and verified on first use. */
async function cached(asset) {
  const target = path.join(CACHE, `${asset.sha256.slice(0, 16)}-${asset.path}`);
  if ((await stat(target).catch(() => null))?.size === asset.bytes) return target;
  let bytes = await download(asset.file);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
  if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) throw new Error(`LaTeX engine file ${asset.path} failed its checksum`);
  await mkdir(CACHE, { recursive: true });
  await writeFile(`${target}.part`, bytes);
  await rename(`${target}.part`, target);
  return target;
}

let files;
const assets = () => (files ??= Promise.all(manifest.assets.map(async (asset) => [asset.path, await cached(asset)])).then(Object.fromEntries).catch((error) => {
  files = null;
  throw error;
}));

/** Runs an engine script with the given globals (`require` is the one build.mjs's banner defines). */
async function run(file, globals) {
  const source = await readFile(file, 'utf8');
  new Function(...Object.keys(globals), source)(...Object.values(globals));
}

function call(engine, args) {
  try {
    return engine.callMain(args);
  } catch (error) {
    if (typeof error?.status === 'number') return error.status;
    throw error;
  }
}

/** Typesets `source` with XeLaTeX in a fresh engine. Resolves to { ok, pdf, errors }. */
export async function compileLatex(source) {
  const paths = await assets();
  const log = [];
  const mod = {
    thisProgram: '/bin/busytex',
    noInitialRun: true,
    locateFile: (name) => paths[name] ?? name,
    // stdout carries the MCP protocol, so the engine's output is only collected.
    print: (text) => log.push(text),
    printErr: (text) => log.push(text),
    preRun: [() => Object.assign(mod.ENV, ENV)],
  };
  const loader = { exports: {} };
  await run(paths['busytex.js'], { module: loader, exports: loader.exports, require, __filename: paths['busytex.js'], __dirname: CACHE });
  await run(paths['cv.js'], { BusytexPipeline: mod, require });
  const engine = await loader.exports(mod);

  const FS = engine.FS;
  FS.mkdirTree(PROJECT);
  FS.writeFile(`${PROJECT}/main.tex`, source);
  FS.chdir(PROJECT);
  let ok = call(engine, ['xelatex', '--no-shell-escape', '--interaction=nonstopmode', '--halt-on-error', '--no-pdf', '--fmt', FORMAT, 'main.tex']) === 0;
  if (ok) ok = call(engine, ['xdvipdfmx', '-o', 'main.pdf', 'main.xdv']) === 0;
  let pdf = null;
  try {
    pdf = FS.readFile(`${PROJECT}/main.pdf`);
  } catch {
    ok = false;
  }
  const errors = [];
  log.forEach((line, i) => {
    if (!line.startsWith('!')) return;
    const at = log.slice(i + 1, i + 12).find((next) => /^l\.\d+/.test(next));
    errors.push(at ? `${line.slice(2)} (line ${at.match(/^l\.(\d+)/)[1]})` : line.slice(2));
  });
  return { ok: ok && !!pdf, pdf, errors: [...new Set(errors)].filter((e) => !/Emergency stop|==> Fatal error/.test(e)) };
}
