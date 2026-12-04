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
console.log('Frontend logic tests passed.');
