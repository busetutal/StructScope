const assert=require('node:assert/strict');
const {parseInput,summarize,explain,estimateGrowth,lineDiff,META}=require('../js/logic.js');
const {cleanError}=require('../js/engine.js');
const {readyLanguages,LANGUAGES}=require('../js/languages.js');
assert.deepEqual(parseInput('[[1,2],3]',2),[[1,2],3]);
assert.throws(()=>parseInput('[1]',2));
assert.throws(()=>parseInput('invalid',1));
const a={pts:[{n:100,t:2,best:1.9,maximum:2.1,spread:.1}]};
const b={pts:[{n:100,t:1,best:.9,maximum:1.1,spread:.2},{n:200,t:.5,best:.4,maximum:.6,spread:.4}]};
assert.equal(summarize(a,b).ratio,2);
assert.equal(summarize(a,b).n,100);
assert.equal(summarize(a,b).overlap,false);
assert.equal(summarize({pts:[]},b),null);

// Growth estimate
const pts=(k)=>[100,300,1000,3000].map(n=>({n,t:1e-6*n**k}));
assert.equal(estimateGrowth(pts(2)).label,'O(n²)');
assert.equal(estimateGrowth(pts(1).map(p=>({...p,t:p.t*10}))).label,'O(n) veya O(n log n)');
assert.equal(estimateGrowth([{n:100,t:1e-4},{n:300,t:1e-4},{n:1000,t:1e-4}]),null,'below timer resolution');
assert.equal(estimateGrowth([{n:100,t:1},{n:200,t:2},{n:300,t:3}]),null,'range too narrow');
assert.equal(estimateGrowth([{n:100,t:.01},{n:1000,t:1,over:true}]),null);

// Diff
assert.deepEqual(lineDiff('a\nb\nc','a\nx\nc').map(d=>d.type),['same','del','add','same']);
assert.deepEqual(lineDiff('a','a\nb').map(d=>d.type),['same','add']);

// Explanations exist for every kind and mention the variable and lines
for(const kind of Object.keys(META)) {
  const t=explain({kind,name:'veri',lineNos:[3,7],inLoop:true,attrs:['x']});
  assert.ok(t.includes('satır 3, 7'),kind);
  assert.ok(t.includes('döngünün içinde')||kind==='numpy'||kind==='strjoin',kind);
}

// Errors and languages
assert.equal(cleanError('Traceback (most recent call last):\n  File "x", line 1\nValueError: bozuk'),'Beklenmeyen bir hata oluştu: ValueError: bozuk');
assert.equal(cleanError('tek satır'),'tek satır');
assert.equal(readyLanguages().length,1);
assert.equal(LANGUAGES.python.runtime,'pyodide');
// Growth uses repeated inner calls: tiny per-call times count when the timed sample is long enough
assert.equal(estimateGrowth([100,300,1000,3000].map(n=>({n,t:1e-8*n,inner:200}))).label.startsWith('O(n)'),true);
assert.equal(estimateGrowth([100,300,1000,3000].map(n=>({n,t:1e-8*n,inner:1}))),null);

// Scale simulation and winner cells
const {extrapolate,classifyCell,heatLines,fmtLong}=require('../js/logic.js');
const g=estimateGrowth([1000,3000,10000].map(n=>({n,t:1e-8*n*n})));
assert.ok(Math.abs(extrapolate(g,1e6).t-1e4)/1e4<1e-6);
assert.equal(extrapolate(g,1e6).far,false);assert.equal(extrapolate(g,1e7).far,true);
assert.equal(extrapolate({...g,reliable:false},1e6),null);
assert.equal(fmtLong(30),null);assert.equal(fmtLong(600),'10.0 dk');assert.equal(fmtLong(7200),'2.0 saat');
assert.equal(classifyCell({t:2,best:1.9,maximum:2.1},{t:1,best:.9,maximum:1.1}).kind,'alt');
assert.equal(classifyCell({t:1,best:.9,maximum:1.1},{t:3,best:2.9,maximum:3.1}).kind,'orig');
assert.equal(classifyCell({t:1,best:.9,maximum:1.2},{t:1.05,best:1,maximum:1.1}).kind,'tie');
assert.equal(classifyCell({t:1,over:true},{t:.1,best:.1,maximum:.1}).bound,true);
assert.equal(classifyCell(null,{t:1}).kind,'none');
assert.equal(heatLines({lines:[{line:3,share:.2,hits:5},{line:4,share:.7,hits:9}]}).top.line,4);
console.log('Frontend logic tests passed.');
