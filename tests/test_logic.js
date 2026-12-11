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
  assert.ok(t.includes('döngünün içinde')||t.includes('döngü')&&(META[kind].algo||kind.startsWith('js_'))||kind==='numpy'||kind==='strjoin',kind);
}
// Algorithm patterns explain the specific variant
assert.ok(explain({kind:'nestedpair',variant:'sum',name:'a',lineNos:[2,3]}).includes('hedef - x'));
assert.ok(explain({kind:'nestedpair',variant:'equal',name:'a',lineNos:[2,3]}).includes('kümede'));
assert.ok(explain({kind:'aggloop',func:'max',name:'a',lineNos:[4]}).includes('max(a)'));
for(const k of ['nestedpair','sortinloop','aggloop']) assert.ok(META[k].algo&&META[k].caveats.some(c=>c.includes('otomatik')),k);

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

// Phase 3
(async()=>{
  const L=require('../js/logic.js');
  const c=L.costEstimate(0.1,{calls:1000,watts:10,pricePerHour:0.04,co2PerKWh:0.5});
  assert.ok(Math.abs(c.cpuHoursMonth-0.1*1000*30/3600)<1e-9);
  assert.ok(Math.abs(c.kWhMonth-0.1*1000*30*10/3.6e6)<1e-12);
  assert.ok(Math.abs(c.co2KgMonth-c.kWhMonth*0.5)<1e-12);
  const big={x:'ğüşıöç'.repeat(200),n:[1,2,3]};
  const tok=await L.encodeShare(big);
  assert.ok(tok.startsWith('r1.')&&/^[A-Za-z0-9_.-]+$/.test(tok));
  assert.deepEqual(await L.decodeShare(tok),big);
  await assert.rejects(L.decodeShare('xx'));
  const S={A:{mode:'run',findings:[{id:'f0',kind:'membership',name:'b',lineNos:[4],safe:true}]},queries:'many',
    res:{f0:{runs:{random:{verify:{status:'same',tested:15},pts:[{n:100,t:1e-4,best:1e-4,maximum:1e-4},{n:3000,t:1e-3,best:1e-3,maximum:1e-3}]}},trace:{big:1}}},
    originals:{random:{pts:[{n:100,t:1e-4,best:1e-4,maximum:1e-4},{n:3000,t:0.3,best:0.29,maximum:0.31}]}},src:'x',custom:[[1]],scenarios:['random'],sizes:[100,3000]};
  const p=L.plainSummary(S).join(' ');
  assert.ok(p.includes('300 kat hızlandırdı'),p);
  assert.ok(p.includes('15 testte'));
  assert.ok(L.aiPrompt(S).includes('```python'));
  assert.equal(L.shareable(S).res.f0.trace,undefined);
  const st=L.plainSummary({A:{mode:'static',findings:[]}});
  assert.ok(st.join(' ').includes('hız ölçülmedi'));
  console.log('Phase 3 logic tests passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Phase 5: learning mode
const {QUIZ, quizGrade, quizLevel} = require('../js/quiz.js');
assert.equal(QUIZ.length, 10);
for (const q of QUIZ) { assert.ok(q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length && q.why.length > 40, q.q); }
let qg = quizGrade({0: 1, 1: 0});
assert.deepEqual([qg.correct, qg.answered, qg.done, qg.wrong], [1, 2, false, [1]]);
qg = quizGrade(Object.fromEntries(QUIZ.map((q, i) => [i, q.answer])));
assert.ok(qg.done && qg.correct === 10 && !qg.wrong.length);
assert.ok(quizLevel(10, 10).startsWith('Kusursuz'));
assert.ok(quizLevel(3, 10).startsWith('Isınma'));
const {PROBLEMS} = require('../js/problems.js');
for (const [k, p] of Object.entries(PROBLEMS)) assert.ok(p.statement && p.src.startsWith('def ') && Array.isArray(p.input) && ['Kolay','Orta','Zor'].includes(p.level), k);
console.log('Phase 5 logic tests passed.');
