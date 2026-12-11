/**
 * Unpacks each Craft app's web release (src/data/craftApps.js) into
 * public/craft/<id>/, ready for this site's CSP and Cloudflare's limits:
 *
 * - Files over 24 MiB (most apps' WebAssembly, up to ~180 MB) exceed
 *   Cloudflare's 25 MiB per-file limit. They are gzipped and cut into
 *   <name>.gz.<n> parts; every script that names them gets a small fetch()
 *   wrapper (CHUNK_SHIM) that joins and inflates the parts, so the app's own
 *   loader works unchanged.
 * - Inline <script> blocks move to files: the CSP allows only 'self' scripts.
 * - Subresource integrity attributes go (the shimmed scripts changed), and so
 *   do preloads of the split files, sample header files and service workers.
 *
 * Runs before `dev` and `build`. public/craft/ is gitignored; an app is
 * fetched again only when its version in craftApps.js changes.
 */
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { CRAFT_APPS } from '../src/data/craftApps.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'craft');
const LIMIT = 24 * 1024 * 1024;
const PART = 20 * 1024 * 1024;
const DROP = new Set(['_headers', '.htaccess', 'sw.js', '.trunk-lock']);
// Bump when the processing below changes, so existing copies are redone.
const FORMAT = 2;

const CHUNK_SHIM = (parts) => `/* craft: joins the gzipped parts of files over 25 MiB (scripts/fetch-craft-apps.js) */
(() => {
  const g = globalThis;
  if (g.__craftParts) return;
  const parts = (g.__craftParts = ${JSON.stringify(parts)});
  const fetch0 = g.fetch.bind(g);
  const type = (name) => (name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
  g.fetch = (input, init) => {
    let url;
    try { url = new URL(input instanceof Request ? input.url : String(input), g.location.href); } catch { return fetch0(input, init); }
    const name = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
    const count = url.origin === g.location.origin ? parts[name] : undefined;
    if (!count) return fetch0(input, init);
    const base = url.href.split(/[?#]/)[0];
    return Promise.all(Array.from({ length: count }, (_, i) => fetch0(base + '.gz.' + i).then((r) => {
      if (!r.ok) throw new Error('craft: ' + name + ' part ' + i + ': HTTP ' + r.status);
      return r.blob();
    }))).then((blobs) => new Response(new Blob(blobs).stream().pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': type(name) } }));
  };
})();
`;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else out.push(path);
  }
  return out;
}

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${error.message}`, { cause: error });
    }
  }
}

async function prepare(app) {
  const dest = join(OUT, app.id);
  const stamp = `${app.version}+${FORMAT}`;
  if ((await readFile(join(dest, '.version'), 'utf8').catch(() => '')) === stamp) return false;

  const zip = await download(`https://github.com/storytold/${app.id}/releases/download/v${app.version}/${app.id}-web-${app.version}.zip`);
  await rm(dest, { recursive: true, force: true });
  const prefix = `${app.id}-web-${app.version}/`;
  for (const [name, data] of Object.entries(unzipSync(zip))) {
    if (name.endsWith('/') || !name.startsWith(prefix)) continue;
    const rel = name.slice(prefix.length);
    if (DROP.has(rel)) continue;
    await mkdir(dirname(join(dest, rel)), { recursive: true });
    await writeFile(join(dest, rel), data);
  }

  // Some releases import a relative module that only exists at the site's root
  // (PhotoCraft 0.24.6: app/photocraft-web.js -> ./snippets/...): copy it where it is looked for.
  for (const file of await walk(dest)) {
    if (!/\.m?js$/.test(file)) continue;
    const code = await readFile(file, 'utf8');
    for (const [, spec] of code.matchAll(/(?:from|import)\s*\(?\s*["'](\.\/[^"']+)["']/g)) {
      const wanted = join(dirname(file), spec);
      const atRoot = join(dest, spec);
      if (wanted === atRoot || (await stat(wanted).catch(() => null)) || !(await stat(atRoot).catch(() => null))) continue;
      await mkdir(dirname(wanted), { recursive: true });
      await copyFile(atRoot, wanted);
    }
  }

  // Split what Cloudflare can't serve.
  const parts = {};
  for (const file of await walk(dest)) {
    if ((await stat(file)).size <= LIMIT) continue;
    const gz = gzipSync(await readFile(file), { level: 9 });
    const count = Math.ceil(gz.length / PART);
    for (let i = 0; i < count; i++) await writeFile(`${file}.gz.${i}`, gz.subarray(i * PART, (i + 1) * PART));
    await rm(file);
    const name = file.slice(file.lastIndexOf('/') + 1);
    if (parts[name]) throw new Error(`${app.id}: two split files named ${name}`);
    parts[name] = count;
  }

  // Scripts that name a split file load it through the shim.
  const names = Object.keys(parts);
  if (names.length) {
    for (const file of await walk(dest)) {
      if (!/\.m?js$/.test(file)) continue;
      const code = await readFile(file, 'utf8');
      if (names.some((name) => code.includes(name))) await writeFile(file, CHUNK_SHIM(parts) + code);
    }
  }

  // index.html: external scripts only, no integrity, no preloads of split files.
  const indexPath = join(dest, 'index.html');
  let html = await readFile(indexPath, 'utf8');
  let n = 0;
  const scripts = [];
  html = html.replace(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g, (whole, attrs = '', body) => {
    if (/\ssrc=/.test(attrs) || !body.trim()) return whole;
    const file = `craft-inline-${n++}.js`;
    scripts.push([file, body]);
    return `<script${attrs} src="./${file}"></script>`;
  });
  for (const [file, body] of scripts) {
    // A classic inline script that names a split file needs the shim too.
    const shim = names.some((name) => body.includes(name)) ? CHUNK_SHIM(parts) : '';
    await writeFile(join(dest, file), shim + body);
  }
  html = html.replace(/\s+integrity="[^"]*"/g, '');
  for (const name of names) html = html.replace(new RegExp(`<link[^>]*href="[^"]*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`, 'g'), '');
  await writeFile(indexPath, html);

  await writeFile(join(dest, '.version'), stamp);
  return true;
}

await mkdir(OUT, { recursive: true });
const only = process.argv.slice(2);
const queue = CRAFT_APPS.filter((app) => !only.length || only.includes(app.id));
let failed = false;
// Three at a time: each holds its zip and its gzipped WebAssembly in memory.
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let app = queue.shift(); app; app = queue.shift()) {
    try {
      if (await prepare(app)) console.log(`craft: ${app.name} ${app.version} ready`);
    } catch (error) {
      failed = true;
      console.error(`craft: ${app.name}: ${error.message}`);
    }
  }
}));
// Offline or GitHub down: carry on without the apps (their pages say so), unless CRAFT_REQUIRED is set.
if (failed && process.env.CRAFT_REQUIRED) process.exit(1);
