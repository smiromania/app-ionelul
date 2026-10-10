/**
 * XeLaTeX in the browser: the wasmtex runtime in a Worker, booted from the
 * trimmed TeX Live bundle in public/latex/ (scripts/build-latex-bundle.mjs).
 * Nothing leaves the device; the only requests are for those static files.
 */
import { createTypesetter } from 'wasmtex';
import manifest from './latex-assets.json';

const BASE = '/latex/';

/** Bytes fetched on the first compile; the browser caches them after that. */
export const DOWNLOAD_BYTES = manifest.assets.reduce((sum, asset) => sum + asset.download, 0);

/**
 * The engine and data ship gzipped and are unpacked here, into blob: URLs the
 * worker fetches. A host that already decoded them is fine too.
 */
async function fetchAsset(asset, onBytes) {
  const response = await fetch(BASE + asset.file);
  if (!response.ok) throw new Error(`${asset.file}: HTTP ${response.status}`);
  const reader = response.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  let blob = new Blob(chunks);
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (magic[0] === 0x1f && magic[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  const type = asset.role === 'engine-wasm' ? 'application/wasm' : 'application/octet-stream';
  return URL.createObjectURL(new Blob([blob], { type }));
}

let booting = null;

/** The shared typesetter, created on first use. `onProgress(fraction)` reports the download. */
export function getTypesetter(onProgress = () => {}) {
  if (!booting) {
    booting = (async () => {
      let loaded = 0;
      const tick = (bytes) => {
        loaded += bytes;
        onProgress(Math.min(1, loaded / DOWNLOAD_BYTES));
      };
      const assets = await Promise.all(
        manifest.assets.map(async (asset) => {
          const url = asset.gzip ? await fetchAsset(asset, tick) : new URL(BASE + asset.file, location.href).href;
          if (!asset.gzip) tick(asset.download);
          return { path: asset.path, bytes: asset.bytes, sha256: asset.sha256, role: asset.role, url };
        }),
      );
      return createTypesetter({
        assetsBaseUrl: new URL(BASE, location.href).href,
        workerUrl: new URL(BASE + manifest.worker, location.href).href,
        inventory: { ...manifest, assets },
        bundles: { preload: ['cv'], onDemand: [] },
      });
    })();
    // A failed start (offline, say) can be retried.
    booting.catch(() => {
      booting = null;
    });
  }
  return booting;
}

/** Typesets `source` with XeLaTeX. Resolves to { ok, pdf, errors, log }. */
export async function compileLatex(source, onProgress) {
  const tex = await getTypesetter(onProgress);
  const result = await tex.typeset({ engine: 'xetex', entry: 'main.tex', files: { 'main.tex': source }, bibliography: 'off', index: 'off' }).done;
  const errors = result.diagnostics.filter((d) => d.severity === 'error').map((d) => (d.line ? `${d.message} (line ${d.line})` : d.message));
  return { ok: result.ok && !!result.pdf, pdf: result.pdf, errors, log: result.log };
}
