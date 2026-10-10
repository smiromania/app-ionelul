import { IN_BROWSER } from './languages';

/**
 * Prepended to JavaScript programs, on the first line so error line numbers
 * stay one off. The page's CSP forbids eval, so the program runs as a blob:
 * module worker; console and readline() report back to the page.
 */
const PRELUDE = `{let __sent=0,__buf='',__type=null,__timer=0,__start=0,__count=0;\
const __flush=()=>{clearTimeout(__timer);__timer=0;if(__buf)postMessage({type:__type,text:__buf});__buf='';__type=null};\
const __post=(type,text)=>{if(__sent>=200000)return;text=text.slice(0,200000-__sent);__sent+=text.length;if(__type!==type)__flush();__type=type;__buf+=text;\
if(__sent>=200000){__flush();postMessage({type:'truncated'})}else{const n=performance.now();if(n-__start>30){__start=n;__count=0}if(__buf.length>=8192||__count++<20)__flush();else __timer||=setTimeout(__flush,30)}};\
globalThis.__ideFlush=__flush;addEventListener('error',__flush);\
const __fmt=(v,d=0)=>{if(typeof v==='string')return d?JSON.stringify(v):v;if(v instanceof Error)return (v.stack||String(v)).replace(/blob:[^\\s)]+:(\\d+):(\\d+)/g,(_,l,c)=>'main.js:'+(l-1)+':'+c);\
if(typeof v==='function')return '[Function '+(v.name||'anonymous')+']';if(typeof v==='bigint')return v+'n';if(typeof v==='symbol')return v.toString();\
if(v===null||typeof v!=='object')return String(v);if(d>3)return Array.isArray(v)?'[Array]':'[Object]';\
if(Array.isArray(v))return '[ '+v.map(x=>__fmt(x,d+1)).join(', ')+' ]';if(v instanceof Map)return 'Map('+v.size+') { '+[...v].map(([k,x])=>__fmt(k,d+1)+' => '+__fmt(x,d+1)).join(', ')+' }';\
if(v instanceof Set)return 'Set('+v.size+') { '+[...v].map(x=>__fmt(x,d+1)).join(', ')+' }';\
const e=Object.entries(v);const n=v.constructor&&v.constructor!==Object?v.constructor.name+' ':'';return e.length?n+'{ '+e.map(([k,x])=>k+': '+__fmt(x,d+1)).join(', ')+' }':n+'{}'};\
const __line=(...a)=>a.map(x=>__fmt(x)).join(' ')+'\\n';\
for(const k of ['log','info','debug','table','dir'])console[k]=(...a)=>__post('out',__line(...a));\
for(const k of ['warn','error','trace','assert'])console[k]=(...a)=>k==='assert'?(a[0]||__post('err','Assertion failed '+__line(...a.slice(1)))):__post('err',__line(...a));\
let __in=__IDE_STDIN__.split('\\n');if(__in.at(-1)==='')__in.pop();globalThis.readline=()=>__in.length?__in.shift():null;\
addEventListener('unhandledrejection',e=>{e.preventDefault();__post('err','Uncaught (in promise) '+__fmt(e.reason)+'\\n')});}`;

const ENDING = '\n;__ideFlush();postMessage({type:\'end\'});\n';

let sucrase;
let acorn;
/**
 * TypeScript types are stripped, not checked: the program runs like JavaScript.
 * The syntax is checked here because a blob: worker that fails to parse
 * reports no message.
 */
async function toJavaScript(lang, code) {
  let source = code;
  if (lang === 'typescript') {
    sucrase ??= await import('sucrase');
    try {
      source = sucrase.transform(code, { transforms: ['typescript'], disableESTransforms: true, keepUnusedImports: true }).code;
    } catch (error) {
      throw syntaxError(error, 1);
    }
  }
  acorn ??= await import('acorn');
  try {
    acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowAwaitOutsideFunction: true, allowHashBang: true });
  } catch (error) {
    throw syntaxError(error);
  }
  return source;
}

/** Acorn counts columns from 0, Sucrase from 1. */
const syntaxError = (error, base = 0) => new SyntaxError(error.message.replace(/\((\d+):(\d+)\)$/, (_, line, column) => `(line ${line}, column ${Number(column) + 1 - base})`));

/**
 * Runs programs and reports what they write through `emit(event)`:
 * { type: 'status', key, percent?, count? }, { type: 'out' | 'err', text },
 * { type: 'table', columns, rows } and finally { type: 'done', exit?, error?, stopped? }.
 */
export function createRunner(emit) {
  const workers = new Map();
  let current = null;
  let id = 0;
  // The last JavaScript program: kept alive after its last line, so its timers can still print.
  let script = null;

  function endScript() {
    if (!script) return;
    script.worker.terminate();
    URL.revokeObjectURL(script.url);
    script = null;
  }

  function finish(event) {
    if (!current) return;
    const { resolve } = current;
    current = null;
    emit({ type: 'done', ...event });
    resolve();
  }

  function runtimeWorker(lang) {
    if (!workers.has(lang)) {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (!current || data.id !== current.id) return;
        if (data.type === 'done') finish({ exit: data.exit, error: data.error });
        else emit(data);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        workers.delete(lang);
        finish({ error: event.message || 'worker error' });
      };
      workers.set(lang, worker);
    }
    return workers.get(lang);
  }

  async function runInBrowser(lang, code, stdin) {
    let source;
    try {
      source = await toJavaScript(lang, code);
    } catch (error) {
      emit({ type: 'err', text: `${error.name === 'SyntaxError' ? 'SyntaxError: ' : ''}${error.message}\n` });
      finish({ exit: 1 });
      return;
    }
    if (!current) return;
    const prelude = PRELUDE.replace('__IDE_STDIN__', () => JSON.stringify(stdin));
    const url = URL.createObjectURL(new Blob([prelude, '\n', source, ENDING], { type: 'text/javascript' }));
    const worker = new Worker(url, { type: 'module' });
    script = { worker, url };
    current.inBrowser = true;
    emit({ type: 'status', key: 'running' });
    worker.onmessage = ({ data }) => {
      if (script?.worker !== worker) return;
      if (data.type === 'end') finish({ exit: 0 });
      else emit(data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      if (script?.worker !== worker) return;
      const where = event.lineno > 1 ? ` (line ${event.lineno - 1})` : '';
      emit({ type: 'err', text: `${event.message}${where}\n` });
      if (current) finish({ exit: 1 });
    };
  }

  return {
    run({ lang, code, stdin }) {
      this.stop(true);
      endScript();
      return new Promise((resolve) => {
        current = { id: ++id, lang, resolve };
        if (IN_BROWSER.has(lang)) runInBrowser(lang, code, stdin);
        else runtimeWorker(lang).postMessage({ id: current.id, lang, code, stdin });
      });
    },
    /** Stops the running program: its worker is terminated (a runtime reloads on the next run). */
    stop(quiet = false) {
      endScript();
      if (!current) return;
      const { lang, inBrowser } = current;
      if (!inBrowser) {
        workers.get(lang)?.terminate();
        workers.delete(lang);
      }
      if (quiet) {
        current.resolve();
        current = null;
      } else finish({ stopped: true });
    },
    dispose() {
      this.stop(true);
      for (const worker of workers.values()) worker.terminate();
      workers.clear();
    },
  };
}
