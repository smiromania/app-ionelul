/**
 * Static server for dist/ that resolves URLs the way Cloudflare does.
 *
 * `vite preview` falls back to dist/index.html for any unmatched path, so it
 * serves the homepage's prerendered HTML at /projects and hides both the
 * per-route files and the 404. This resolves:
 *
 *   /path        -> dist/path            (exact file)
 *   /path        -> dist/path.html       (prerendered page)
 *   /path        -> dist/path/index.html (directory index)
 *   anything else-> dist/404.html with a real HTTP 404
 *
 * Unknown /ro/* URLs get dist/ro/404.html, like not_found_handling in
 * wrangler.jsonc, so what you see locally is what deploys.
 *
 * Headers come from dist/_headers as Cloudflare applies them: every matching
 * rule in order, `*` matching anything, `! Name` removing a header an earlier
 * rule set. So the CSP and framing rules are exercised by the e2e tests too.
 */
import { createReadStream } from 'node:fs';
import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT) || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function parseHeaders() {
  let text;
  try {
    text = readFileSync(join(DIST, '_headers'), 'utf8');
  } catch {
    return [];
  }
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const pattern = new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:\w+/g, '[^/]+')}$`);
      rules.push({ pattern, ops: [] });
    } else if (rules.length) {
      const entry = line.trim();
      if (entry.startsWith('!')) rules.at(-1).ops.push([entry.slice(1).trim().toLowerCase(), null]);
      else {
        const colon = entry.indexOf(':');
        rules.at(-1).ops.push([entry.slice(0, colon).trim().toLowerCase(), entry.slice(colon + 1).trim()]);
      }
    }
  }
  return rules;
}

const RULES = parseHeaders();

function headersFor(pathname) {
  const out = {};
  for (const { pattern, ops } of RULES) {
    if (!pattern.test(pathname)) continue;
    for (const [name, value] of ops) {
      if (value === null) delete out[name];
      else out[name] = out[name] ? `${out[name]}, ${value}` : value;
    }
  }
  return out;
}

async function resolveFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Malformed percent-encoding (e.g. "/%zz"): treat as not found.
    return null;
  }

  // normalize() collapses any ../ before it can escape DIST.
  const rel = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const candidates = [join(DIST, rel), join(DIST, `${rel}.html`), join(DIST, rel, 'index.html')];

  for (const candidate of candidates) {
    if (!candidate.startsWith(DIST)) continue;
    try {
      const info = await stat(candidate);
      if (info.isFile()) return candidate;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://localhost:${PORT}`);
  const file = await resolveFile(pathname);

  if (file) {
    res.writeHead(200, { ...headersFor(pathname), 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
    return;
  }

  res.writeHead(404, { ...headersFor(pathname), 'Content-Type': TYPES['.html'] });
  const localized = pathname.startsWith('/ro/') ? join(DIST, 'ro', '404.html') : null;
  createReadStream(localized ?? join(DIST, '404.html')).pipe(res);
}).listen(PORT, () => {
  console.log(`serving dist/ like Cloudflare Pages on http://localhost:${PORT}`);
});
