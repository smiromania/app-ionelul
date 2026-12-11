/**
 * Runs Python, Lua, SQL, C and C++ for the online IDE. One worker per
 * language stays alive between runs, so each runtime loads once; the page
 * terminates it to stop a program.
 *
 * In:  { id, lang, code, stdin }
 * Out: { id, type: 'status', key, percent? } while loading,
 *      { id, type: 'out' | 'err', text } as the program writes,
 *      { id, type: 'table', columns, rows } for each SQL result,
 *      { id, type: 'done', exit?, error? } at the end.
 */
import initSqlJs from 'sql.js';
import sqlWasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { LuaFactory } from 'wasmoon';
import luaWasm from 'wasmoon/dist/glue.wasm?url';
import { ConsoleStdout, File, OpenFile, WASI } from '@bjorn3/browser_wasi_shim';

const PYODIDE = new URL('/pyodide/', location.origin).href;
/* global __PYODIDE_VERSION__ -- set by vite.config.js */
const PYODIDE_PACKAGES = `https://cdn.jsdelivr.net/pyodide/v${__PYODIDE_VERSION__}/full/`;
const CLANG = new URL('/clang/', location.origin).href;
// Gzipped by scripts/copy-vendor-assets.js; their compressed sizes add up to ~27 MB.
const CLANG_GZIPPED = ['llvm.core.wasm', 'llvm-resources.tar'];

// Output is batched and capped here: a print loop can't flood the page with messages.
// Writes go out at once up to a rate, since a busy program never lets a timer fire;
// past that rate they are batched.
const LIMIT = 200_000;
let job = 0;
let sent = 0;
let buffer = { type: null, text: '' };
let timer = 0;
let burst = { start: 0, count: 0 };

function flush() {
  clearTimeout(timer);
  timer = 0;
  if (buffer.text) postMessage({ id: job, type: buffer.type, text: buffer.text });
  buffer = { type: null, text: '' };
}

function write(type, text) {
  if (!text || sent >= LIMIT) return;
  const kept = text.slice(0, LIMIT - sent);
  sent += kept.length;
  if (buffer.type !== type) flush();
  buffer.type = type;
  buffer.text += kept;
  if (sent >= LIMIT) {
    flush();
    postMessage({ id: job, type: 'truncated' });
    return;
  }
  const now = performance.now();
  if (now - burst.start > 30) burst = { start: now, count: 0 };
  if (buffer.text.length >= 8192 || burst.count++ < 20) flush();
  else timer ||= setTimeout(flush, 30);
}

const send = (message) => {
  flush();
  postMessage({ id: job, ...message });
};
const out = (text) => write('out', text);
const err = (text) => write('err', text);

/** Hands out stdin by line, the way input(), io.read and std::cin consume it. */
function reader(text) {
  let at = 0;
  return {
    line() {
      if (at >= text.length) return null;
      const end = text.indexOf('\n', at);
      const line = text.slice(at, end < 0 ? text.length : end);
      at = end < 0 ? text.length : end + 1;
      return line;
    },
    rest() {
      const rest = text.slice(at);
      at = text.length;
      return rest;
    },
  };
}

let pyodide;
async function python(code, stdin) {
  if (!pyodide) {
    send({ type: 'status', key: 'loadingPython' });
    const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`);
    pyodide = await loadPyodide({ indexURL: PYODIDE, packageBaseUrl: PYODIDE_PACKAGES });
  }
  const decoder = new TextDecoder();
  pyodide.setStdout({ write: (bytes) => (out(decoder.decode(bytes, { stream: true })), bytes.length) });
  pyodide.setStderr({ write: (bytes) => (err(decoder.decode(bytes, { stream: true })), bytes.length) });
  let fed = false;
  pyodide.setStdin({ stdin: () => (fed ? null : ((fed = true), stdin)) });
  await pyodide.loadPackagesFromImports(code, { messageCallback: () => send({ type: 'status', key: 'loadingPackages' }), errorCallback: err });
  send({ type: 'status', key: 'running' });
  const globals = pyodide.globals.get('dict')();
  globals.set('__name__', '__main__');
  try {
    return await pythonMain(code, globals);
  } catch (error) {
    err(pythonTraceback(error.message));
    return 1;
  } finally {
    pyodide.runPython('import sys; sys.stdout.flush(); sys.stderr.flush()');
    globals.destroy();
  }
}

let pythonMainFn;
/** Runs the program, turning sys.exit() into an exit code: left uncaught, SystemExit escapes Pyodide's event loop. */
function pythonMain(code, globals) {
  pythonMainFn ??= pyodide.runPython(`
import sys
from pyodide.code import eval_code_async

async def __ide_main(code, globals):
    try:
        await eval_code_async(code, globals, return_mode='none', filename='main.py')
    except SystemExit as exit:
        if exit.code is None or isinstance(exit.code, int):
            return exit.code or 0
        print(exit.code, file=sys.stderr)
        return 1
    return 0

__ide_main
`);
  return pythonMainFn(code, globals);
}

/** Drops Pyodide's own frames, so the traceback starts in the user's code. */
function pythonTraceback(message) {
  const lines = message.split('\n');
  const first = lines.findIndex((line) => line.startsWith('  File "main.py"'));
  return first < 0 ? message : ['Traceback (most recent call last):', ...lines.slice(first)].join('\n');
}

let luaFactory;
async function lua(code, stdin) {
  luaFactory ??= new LuaFactory(luaWasm);
  const engine = await luaFactory.createEngine();
  const input = reader(stdin);
  engine.global.set('__ide_write', (text) => out(text));
  engine.global.set('__ide_read', (format) => {
    const kind = String(format ?? 'l').replace(/^\*/, '')[0];
    if (kind === 'a') return input.rest();
    if (kind === 'n') {
      const line = input.line();
      const number = line === null ? NaN : Number(line.trim());
      return Number.isNaN(number) ? null : number;
    }
    const line = input.line();
    return line === null ? null : kind === 'L' ? `${line}\n` : line;
  });
  await engine.doString(`
    print = function(...)
      local parts = table.pack(...)
      for i = 1, parts.n do parts[i] = tostring(parts[i]) end
      __ide_write(table.concat(parts, '\\t') .. '\\n')
    end
    io.write = function(...)
      local parts = table.pack(...)
      for i = 1, parts.n do __ide_write(tostring(parts[i])) end
      return io
    end
    io.read = function(format) return __ide_read(format) end
    io.lines = function() return function() return __ide_read('l') end end
  `);
  engine.global.set('__ide_code', code);
  send({ type: 'status', key: 'running' });
  try {
    await engine.doString('local main, problem = load(__ide_code, "=main.lua"); if not main then error(problem, 0) end; return main()');
    return 0;
  } catch (error) {
    err(`${String(error.message ?? error).split('\nstack traceback:')[0]}\n`);
    return 1;
  } finally {
    engine.global.close();
  }
}

let SQL;
async function sql(code) {
  SQL ??= await initSqlJs({ locateFile: () => sqlWasm });
  send({ type: 'status', key: 'running' });
  const db = new SQL.Database();
  let changed = 0;
  try {
    // Statement by statement, so the results before a failing one still show.
    for (const statement of db.iterateStatements(code)) {
      const rows = [];
      while (statement.step()) rows.push(statement.get().map((value) => (value instanceof Uint8Array ? `<${value.length} bytes>` : value)));
      const columns = statement.getColumnNames();
      statement.free();
      if (columns.length) send({ type: 'table', columns, rows });
      else changed += db.getRowsModified();
    }
    if (changed) send({ type: 'status', key: 'rowsChanged', count: changed });
    return 0;
  } catch (error) {
    err(`${error.message}\n`);
    return 1;
  } finally {
    db.close();
  }
}

let clang;
/** Loads YoWASP Clang, serving its gzipped files unpacked and reporting the download. */
async function loadClang() {
  const plainFetch = self.fetch.bind(self);
  const sizes = {};
  const done = {};
  const progress = () => {
    const total = Object.values(sizes).reduce((a, b) => a + b, 0);
    const loaded = Object.values(done).reduce((a, b) => a + b, 0);
    if (total) send({ type: 'status', key: 'loadingCompiler', percent: Math.min(100, Math.round((loaded / total) * 100)) });
  };
  self.fetch = async (input, init) => {
    const name = String(input?.url ?? input).split('/').pop();
    if (!CLANG_GZIPPED.includes(name)) return plainFetch(input, init);
    const response = await plainFetch(`${CLANG}${name}.gz`, init);
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    sizes[name] = Number(response.headers.get('Content-Length')) || 0;
    done[name] = 0;
    const chunks = [];
    for (const reader = response.body.getReader(); ; ) {
      const { value, done: end } = await reader.read();
      if (end) break;
      chunks.push(value);
      done[name] += value.length;
      progress();
    }
    let blob = new Blob(chunks);
    const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    // A server may already have undone the gzip (Content-Encoding).
    if (magic[0] === 0x1f && magic[1] === 0x8b) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
    return new Response(blob, { headers: { 'Content-Type': name.endsWith('.wasm') ? 'application/wasm' : 'application/x-tar' } });
  };
  send({ type: 'status', key: 'loadingCompiler', percent: 0 });
  clang = await import(/* @vite-ignore */ `${CLANG}bundle.js`);
}

async function native(code, stdin, lang) {
  if (!clang) await loadClang();
  const source = lang === 'c' ? 'main.c' : 'main.cpp';
  const args = lang === 'c' ? ['clang', '-std=c17'] : ['clang++', '-std=c++20', '-fno-exceptions'];
  const decoder = new TextDecoder();
  let diagnostics = '';
  let files;
  try {
    files = await clang.runClang([...args, '-O2', '-Wall', '-fno-color-diagnostics', source, '-o', 'main.wasm'], { [source]: code }, {
      stderr: (bytes) => bytes && (diagnostics += decoder.decode(bytes, { stream: true })),
      fetchProgress: () => {},
    });
  } catch (error) {
    if (!(error instanceof clang.Exit)) throw error;
    err(diagnostics);
    send({ type: 'status', key: 'compileFailed' });
    return error.code || 1;
  }
  err(diagnostics);
  send({ type: 'status', key: 'running' });
  const outDecoder = new TextDecoder();
  const errDecoder = new TextDecoder();
  const wasi = new WASI(['main'], [], [
    new OpenFile(new File(new TextEncoder().encode(stdin))),
    new ConsoleStdout((bytes) => out(outDecoder.decode(bytes, { stream: true }))),
    new ConsoleStdout((bytes) => err(errDecoder.decode(bytes, { stream: true }))),
  ]);
  const instance = await WebAssembly.instantiate(await WebAssembly.compile(files['main.wasm']), { wasi_snapshot_preview1: wasi.wasiImport });
  try {
    return wasi.start(instance);
  } catch (error) {
    // A trap: out-of-bounds access, abort(), unreachable code, stack overflow.
    err(`\n${error.message}\n`);
    return 134;
  }
}

const RUNNERS = { python, lua, sql, c: native, cpp: native };

onmessage = async ({ data: { id, lang, code, stdin } }) => {
  job = id;
  sent = 0;
  try {
    const exit = await RUNNERS[lang](code, stdin, lang);
    send({ type: 'done', exit });
  } catch (error) {
    send({ type: 'done', error: String(error?.message ?? error) });
  }
};
