// A static-only language: its core is plain JavaScript that defines a global with dispatch(json).
// Adding another such language is one line in RUNTIMES.
function staticRuntime(core, global) {
  return {core, initTimeout: 15000, worker: () => `let core; self.onmessage = ({data:m}) => { try {
        if(m.op === 'init') { core = (0, eval)(m.core + '\\n;${global}'); self.postMessage({id:m.id,value:true}); }
        else self.postMessage({id:m.id,value:JSON.parse(core.dispatch(JSON.stringify(m)))});
      } catch(e) { self.postMessage({id:m.id,error:String(e.message || e)}); } };`};
}

// Runtime engine: every language runs in a cancellable Web Worker and speaks the same
// JSON protocol (op: analyze | meta | verify | bench | memory | trace). A runtime only
// has to know how to boot its interpreter and load the language's core file.
const RUNTIMES = {
  pyodide: {
    core: 'python/core.py',
    initTimeout: 90000,
    worker: () => `let py; self.onmessage = async ({data:m}) => { try {
        if(m.op === 'init') {
          importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');
          py = await loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/'});
          py.runPython(m.core);
          self.postMessage({id:m.id,value:true});
        } else {
          const dispatch = py.globals.get('dispatch');
          try { self.postMessage({id:m.id,value:JSON.parse(dispatch(JSON.stringify(m)))}); }
          finally { dispatch.destroy(); }
        }
      } catch(e) { self.postMessage({id:m.id,error:String(e.message || e)}); } };`
  },
  // JavaScript: parsed with Acorn (TypeScript through a plugin) inside the worker. A single runnable
  // function and its alternatives are executed and timed in the same worker.
  acornjs: {
    core: 'javascript/core.js',
    initTimeout: 30000,
    // A blob worker has no base URL, so the bundled parser is loaded by its absolute address.
    worker: () => `let core; self.onmessage = ({data:m}) => { try {
        if(m.op === 'init') {
          importScripts(${JSON.stringify(new URL('javascript/vendor/parsers.js', location.href).href)});
          core = (0, eval)(m.core + '\\n;StructScopeJS');
          self.postMessage({id:m.id,value:true});
        } else {
          self.postMessage({id:m.id,value:JSON.parse(core.dispatch(JSON.stringify(m)))});
        }
      } catch(e) { self.postMessage({id:m.id,error:String(e.message || e)}); } };`
  },
  // Java: read by a tokenizer written in JavaScript; nothing is compiled or run.
  javastatic: staticRuntime('java/core.js', 'StructScopeJava')
};

// Turns interpreter tracebacks into one readable line; keeps the last "Error: message" line.
function cleanError(text) {
  const lines = String(text || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (lines.length <= 1) return lines[0] || 'Bilinmeyen hata.';
  const last = [...lines].reverse().find(l => /^[A-Za-z_.]*(Error|Exception)\b/.test(l)) || lines.at(-1);
  return 'Beklenmeyen bir hata oluştu: ' + last;
}

class EngineError extends Error {
  constructor(info) {
    super(info.message);
    this.line = info.line ?? null; this.text = info.text ?? null; this.hint = info.hint ?? null;
  }
}

const Engine = {
  worker: null, ready: false, pending: new Map(), serial: 0, initPromise: null, fetchController:null,
  runtime: 'pyodide',
  use(runtime) {
    if (!RUNTIMES[runtime]) throw new Error('Bilinmeyen çalışma ortamı: ' + runtime);
    if (runtime !== this.runtime) { this.reset(); this.runtime = runtime; }
  },
  async ensure(status = () => {}) {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;
    const rt = RUNTIMES[this.runtime];
    this.initPromise = (async () => {
      status('Çalışma ortamı hazırlanıyor. İlk açılış internet hızına göre sürebilir…');
      this.fetchController = new AbortController();
      const response = await fetch(rt.core,{signal:this.fetchController.signal});
      if (!response.ok) throw new Error('Analiz motoru okunamadı. Uygulamayı Baslat.cmd ile açın.');
      const core = await response.text();
      if(this.fetchController.signal.aborted) throw new Error('İptal edildi.');
      this.fetchController = null;
      const url = URL.createObjectURL(new Blob([rt.worker()], {type:'text/javascript'}));
      try { this.worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
      this.worker.onmessage = ({data:m}) => {
        const p = this.pending.get(m.id); if (!p) return;
        clearTimeout(p.timer); this.pending.delete(m.id);
        if (m.error) p.reject(new Error(cleanError(m.error)));
        else if (m.value && typeof m.value === 'object' && m.value.__error__) p.reject(new EngineError(m.value.__error__));
        else p.resolve(m.value);
      };
      this.worker.onerror = e => this.reset(e.message || 'Worker hatası');
      await this.call({op:'init',core},rt.initTimeout);
      this.ready = true;
    })();
    try { await this.initPromise; }
    catch(e) { this.reset(e.message); throw e; }
    finally { this.initPromise = null; }
  },
  call(message, timeout = 25000) {
    return new Promise((resolve,reject) => {
      if (!this.worker) { reject(new Error('Analiz motoru hazır değil.')); return; }
      const id = ++this.serial;
      const timer = setTimeout(() => this.reset('İşlem süre sınırını aştı; motor durduruldu. Girdi boyutunu küçültüp yeniden deneyin.'),timeout);
      this.pending.set(id,{resolve,reject,timer});
      this.worker.postMessage({...message,id});
    });
  },
  reset(message = 'İptal edildi.') {
    if(this.fetchController) this.fetchController.abort();
    if (this.worker) this.worker.terminate();
    this.worker = null; this.ready = false;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error(message)); }
    this.pending.clear();
  },
  cancel() { this.reset(); }
};
if (typeof module !== 'undefined') module.exports = {cleanError};
