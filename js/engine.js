const Engine = {
  worker: null, ready: false, pending: new Map(), serial: 0, initPromise: null, fetchController:null,
  async ensure(status = () => {}) {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      status('Python hazırlanıyor. İlk açılış internet hızına göre sürebilir…');
      this.fetchController = new AbortController();
      const response = await fetch('python/core.py',{signal:this.fetchController.signal});
      if (!response.ok) throw new Error('Python motoru okunamadı. Uygulamayı Baslat.cmd ile açın.');
      const core = await response.text();
      if(this.fetchController.signal.aborted) throw new Error('İptal edildi.');
      this.fetchController = null;
      const source = `let py; self.onmessage = async ({data:m}) => { try {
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
      } catch(e) { self.postMessage({id:m.id,error:String(e.message || e)}); } };`;
      const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
      try { this.worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
      this.worker.onmessage = ({data:m}) => {
        const p = this.pending.get(m.id); if (!p) return;
        clearTimeout(p.timer); this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value);
      };
      this.worker.onerror = e => this.reset(e.message || 'Worker hatası');
      await this.call({op:'init',core},90000);
      this.ready = true;
    })();
    try { await this.initPromise; }
    catch(e) { this.reset(e.message); throw e; }
    finally { this.initPromise = null; }
  },
  call(message, timeout = 25000) {
    return new Promise((resolve,reject) => {
      if (!this.worker) { reject(new Error('Python motoru hazır değil.')); return; }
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
