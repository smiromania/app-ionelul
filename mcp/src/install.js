/**
 * Large packages the AI tools need (ONNX Runtime, Transformers.js) are not
 * dependencies of the server: the first call that needs one installs it with
 * npm into the cache, so the rest of the server stays small.
 */
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export const CACHE = path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'app-ionelul-mcp');

function npmInstall(prefix, spec) {
  return new Promise((done, fail) => {
    const args = ['install', '--prefix', prefix, '--no-save', '--no-audit', '--no-fund', '--loglevel=error', spec];
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { stdio: ['ignore', 'ignore', 'pipe'], shell: process.platform === 'win32' });
    let log = '';
    child.stderr.on('data', (chunk) => (log += chunk));
    child.on('error', (error) => fail(new Error(`Could not run npm to install ${spec}: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`Installing ${spec} failed:\n${log.trim().slice(-1000)}`))));
  });
}

const loading = new Map();
/**
 * `name`: the copy `load` finds (the package's own in development), else
 * `name@version` installed into the cache. `load` must be `() => import('<name>')`
 * written out, so the bundler leaves that import alone.
 */
export function installed(name, version, load) {
  if (!loading.has(name)) {
    const promise = (async () => {
      try {
        return await load();
      } catch {
        const prefix = path.join(CACHE, `${name.replace('/', '-').replace('@', '')}-${version}`);
        const entry = path.join(prefix, 'node_modules', name, 'package.json');
        if (!(await stat(entry).catch(() => null))) await npmInstall(prefix, `${name}@${version}`);
        return createRequire(entry)(name);
      }
    })();
    promise.catch(() => loading.delete(name));
    loading.set(name, promise);
  }
  return loading.get(name);
}
