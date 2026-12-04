const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
class MockWorker {
  postMessage(m) {
    if(m.op==='never')return;
    setTimeout(()=>this.onmessage({data:{id:m.id,value:m.op==='init'?true:{ok:true}}}),0);
  }
  terminate(){this.terminated=true;}
}
const context=vm.createContext({Worker:MockWorker,fetch:async()=>({ok:true,text:async()=>''}),Blob,URL,AbortController,setTimeout,clearTimeout,Map,Error});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../js/engine.js'),'utf8')+';globalThis.engine=Engine;',context);
(async()=>{
  const e=context.engine;
  await e.ensure();assert.equal(e.ready,true);
  assert.equal((await e.call({op:'meta'})).ok,true);
  const cancelled=e.call({op:'never'});e.cancel();
  await assert.rejects(cancelled,/İptal/);assert.equal(e.ready,false);assert.equal(e.pending.size,0);
  await e.ensure();assert.equal(e.ready,true);
  await assert.rejects(e.call({op:'never'},5),/süre sınırını/);assert.equal(e.ready,false);
  await e.ensure();assert.equal(e.ready,true);e.cancel();
  console.log('Worker lifecycle tests passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
