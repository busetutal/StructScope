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
  assert.ok(t.includes('döngünün içinde')||t.includes('döngü')&&(META[kind].algo||kind.startsWith('js_')||kind.startsWith('java_'))||kind==='numpy'||kind==='strjoin'||kind==='java_removeall',kind);
}
// Algorithm patterns explain the specific variant
assert.ok(explain({kind:'nestedpair',variant:'sum',name:'a',lineNos:[2,3]}).includes('hedef - x'));
assert.ok(explain({kind:'nestedpair',variant:'equal',name:'a',lineNos:[2,3]}).includes('kümede'));
assert.ok(explain({kind:'aggloop',func:'max',name:'a',lineNos:[4]}).includes('max(a)'));
for(const k of ['nestedpair','sortinloop','aggloop']) assert.ok(META[k].algo&&META[k].caveats.some(c=>c.includes('otomatik')),k);

// Errors and languages
assert.equal(cleanError('Traceback (most recent call last):\n  File "x", line 1\nValueError: bozuk'),'Beklenmeyen bir hata oluştu: ValueError: bozuk');
assert.equal(cleanError('tek satır'),'tek satır');
assert.deepEqual(readyLanguages().map(l=>l.id),['python','javascript','java']);
assert.ok(LANGUAGES.java.staticOnly && LANGUAGES.java.runtime==='javastatic' && LANGUAGES.java.placeholder && LANGUAGES.java.runNote);
// Java explanations name the receiver's declared type and the reason a finding is only possible
assert.ok(explain({kind:'java_contains',name:'a',lineNos:[3],recvType:'List<String>',lang:'java'}).includes('List<String>'));
assert.ok(explain({kind:'aggloop',func:'max',name:'a',lineNos:[4],lang:'java'}).includes('döngüden önce'));
assert.ok(!LANGUAGES.javascript.staticOnly && LANGUAGES.javascript.runtime==='acornjs' && LANGUAGES.javascript.inputHint);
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

// Phase 5: community hardware comparison
const HW = require('../js/hardware.js');
assert.equal(HW.hwScore({...HW.HW_REFERENCE}), 1000);
assert.equal(HW.hwScore(Object.fromEntries(HW.HW_IDS.map(id => [id, HW.HW_REFERENCE[id] / 2]))), 2000);
assert.equal(HW.hwScore({list_member: 1}), null);
const dev = HW.hwDevice({userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', hardwareConcurrency: 8, deviceMemory: 8});
assert.deepEqual(dev, {browser: 'Edge 131', os: 'Windows', cores: 8, memoryGB: 8});
assert.equal(HW.hwDevice({userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'}).browser, 'Safari 17');
const entry = HW.hwEntry({version: '2.5.0', python: '3.12.1', tests: HW.HW_IDS.map(id => ({id, ms: HW.HW_REFERENCE[id]}))}, {userAgent: 'X Firefox/133.0 Linux', hardwareConcurrency: 4}, new Date('2026-12-11'));
assert.equal(entry.score, 1000); assert.equal(entry.date, '2026-12-11'); assert.ok(!JSON.stringify(entry).includes('Mozilla'));
const url = new URL(HW.hwIssueUrl(entry, 'eski dizüstü'));
assert.equal(url.searchParams.get('template'), 'donanim.yml');
assert.ok(url.searchParams.get('title').startsWith('[Donanım] 1000 puan · Linux · Firefox 133'));
const body = '### Sonuç\n\n```json\n' + url.searchParams.get('sonuc') + '\n```\n\n### Cihaz\n\neski dizüstü';
const parsed = HW.hwParseIssue({title: url.searchParams.get('title'), body, labels: [], html_url: 'https://github.com/x/1', user: {login: 'u'}});
assert.equal(parsed.score, 1000); assert.equal(parsed.note, 'eski dizüstü'); assert.equal(parsed.device.cores, 4);
// The score is recomputed from the times, not trusted from the issue
const forged = JSON.parse(url.searchParams.get('sonuc')); forged.score = 999999;
assert.equal(HW.hwParseIssue({title: '[Donanım] x', body: '```json\n' + JSON.stringify(forged) + '\n```', labels: []}).score, 1000);
// Rejected: other issues, pull requests, missing tests, absurd values, issues marked invalid
assert.equal(HW.hwParseIssue({title: 'Hata', body}), null);
assert.equal(HW.hwParseIssue({title: '[Donanım] x', body, pull_request: {}}), null);
assert.equal(HW.hwParseIssue({title: '[Donanım] x', body, labels: [{name: 'gecersiz'}]}), null);
const bad = JSON.parse(url.searchParams.get('sonuc')); bad.tests.sort_ints = -1;
assert.equal(HW.hwParseIssue({title: '[Donanım] x', body: '```json\n' + JSON.stringify(bad) + '\n```'}), null);
assert.equal(HW.hwParseIssue({title: '[Donanım] x', body: '```json\n{bozuk\n```'}), null);
assert.equal(HW.hwPercentile(1500, [{score: 1000}, {score: 2000}]), 50);
assert.equal(HW.hwPercentile(1500, []), null);
console.log('Phase 5 hardware tests passed.');
