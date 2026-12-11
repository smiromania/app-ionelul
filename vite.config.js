import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// CDN URLs follow the installed versions, so a dependency bump updates them too.
const installed = (name) => JSON.parse(readFileSync(new URL(`./node_modules/${name}/package.json`, import.meta.url), 'utf8')).version
const versions = {
  __ORT_VERSION__: JSON.stringify(installed('onnxruntime-web')),
  __PYODIDE_VERSION__: JSON.stringify(installed('pyodide')),
}

/**
 * ONNX Runtime references its ~27 MB WASM via `new URL(..., import.meta.url)`
 * as a fallback, so Vite copies it into dist/. It's never fetched from there
 * (transformers.js points the runtime at jsDelivr), and it's over Cloudflare's
 * 25 MiB per-file limit, which would fail the deploy. Drop it from the build.
 */
function dropOnnxRuntimeWasm() {
  return {
    name: 'drop-onnx-runtime-wasm',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const fileName of Object.keys(bundle)) {
        if (/(^|\/)ort-wasm[^/]*\.wasm$/.test(fileName)) delete bundle[fileName]
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), dropOnnxRuntimeWasm()],
  define: versions,
  // Tool workers import transformers.js, which code-splits: needs ES workers.
  worker: { format: 'es', plugins: () => [dropOnnxRuntimeWasm()] },
  // transformers.js ships prebuilt ESM with its own WASM loading; pre-bundling
  // it in dev breaks the runtime's file lookups.
  // ffmpeg.wasm starts its worker from its own folder: pre-bundling loses it.
  optimizeDeps: { exclude: ['@huggingface/transformers', '@ffmpeg/ffmpeg'] },
})
