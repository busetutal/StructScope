// JavaScript core: runnable detection, alternatives, behaviour check and timing (node tests/test_js_run.js).
const assert = require('assert');
const C = require('../javascript/core.js');
const {EXAMPLES_JS} = require('../js/examples_js.js');
const call = m => JSON.parse(C.dispatch(JSON.stringify(m)));
const analyze = src => call({op: 'analyze', src});
const safe = src => analyze(src).findings.filter(f => f.safe).map(f => f.kind);
const verify = (src, f, custom) => call({op: 'verify', src, alt: f.altSrc, fname: analyze(src).P.fname, k: custom.length, custom, scenario: 'random', queries: 'many'});

// Every gallery example: the alternative behaves the same and is timed without errors
for (const [name, e] of Object.entries(EXAMPLES_JS)) {
  const A = analyze(e.src);
  for (const f of A.findings.filter(x => x.safe)) {
    const v = verify(e.src, f, e.input);
    assert.equal(v.status, 'same', name + ': ' + JSON.stringify(v));
    assert.ok(v.tested >= 13, name);
    const base = {fname: A.P.fname, k: A.P.params.length, custom: e.input, scenario: 'random', queries: 'many', n: 300, repeats: 3};
    for (const src of [e.src, f.altSrc]) {
      const r = call({...base, op: 'bench', src});
      assert.ok(!r.err && r.t > 0 && r.samples.length === 3 && r.best <= r.t && r.t <= r.maximum, name);
    }
  }
}

// Which code runs: one function with 1-3 plain parameters, declarations only, no host APIs
assert.equal(analyze('function f(a) { return a; }\nf([1]);').mode, 'static');
assert.ok(analyze('import x from "y";\nexport function f(a) { return a; }').modeReason.includes('import'));
assert.ok(analyze('function f(a) { return fetch(a); }').modeReason.includes('fetch'));
assert.ok(analyze('async function f(a) { return a; }').modeReason.includes('async'));
assert.ok(analyze('function f({a}) { return a; }').modeReason.includes('parametre'));
assert.ok(analyze('class A { m(a) { return a; } }').modeReason.includes('sınıf'));
let A = analyze('"use strict";\nconst LIMIT = 3;\nexport const f = (a, b = 2) => a.length + b;\nclass Yardimci {}');
assert.equal(A.mode, 'run'); assert.equal(A.P.fname, 'f'); assert.deepEqual(A.P.params, ['a', 'b']);
assert.equal(call({op: 'bench', src: 'export const f = (a, b = 2) => a.length + b;', fname: 'f', k: 2, custom: [[1], 2], scenario: 'random', queries: 'many', n: 10, repeats: 1}).over, false);

// Alternatives are only made when the value cannot change under them
assert.deepEqual(safe('function f(a, b) { const r = []; for (const x of a) if (b.includes(x)) r.push(x); return r; }'), ['js_includes']);
assert.deepEqual(safe('function f(a, b) { const r = []; for (const x of a) { if (b.includes(x)) r.push(x); b.push(x); } return r; }'), []);
assert.deepEqual(safe('function f(a, g) { let n = 0; for (const x of a) { const b = g[x]; if (b.includes(x)) n++; } return n; }'), []);
assert.deepEqual(safe('function f(a, g) { let n = 0; for (const k of a) { const b = g; for (const x of a) if (b.includes(x)) n++; } return n; }'), []);
assert.deepEqual(safe('function f(a, b) { return a.map(x => b.indexOf(x)); }'), ['js_indexof']);
// Arrow function with an expression body gets a block for the cache
const arrow = analyze('const f = (a, b) => a.filter(x => b.includes(x));').findings[0];
assert.ok(arrow.safe && /=> \{ let __ss0; return a\.filter/.test(arrow.altSrc), arrow.altSrc);
// find with a computed key or extra parameters stays a suggestion
assert.deepEqual(safe('function f(a, b) { return a.map(x => b.find(y => y.id === x.k)); }'), ['js_lookup']);
assert.deepEqual(safe('function f(a, b) { return a.map(x => b.find((y, i) => y.id === x.k)); }'), []);
assert.deepEqual(safe('function f(a, b) { return a.map(x => b.find(y => y.id == x)); }'), []);
// The queue: only push / shift / length may touch it
assert.deepEqual(safe('function f(g) { const q = [0]; let n = 0; while (q.length) { const x = q.shift(); n++; if (x < g) q.push(x + 1); } return n; }'), ['js_shift']);
assert.deepEqual(safe('function f(g) { const q = [0]; let n = 0; while (q.length) { const x = q.shift(); n += q[0] || 0; if (x < g) q.push(x + 1); } return n; }'), []);
assert.deepEqual(safe('function f(q) { let n = 0; while (q.length) n += q.shift(); return n; }'), []);
// Spread copies: only a fresh local value that is not shared
assert.deepEqual(safe('function f(a) { let s = []; for (const x of a) { s = [...s, x * 2]; } return s; }'), ['js_spread']);
assert.deepEqual(safe('function f(a) { let s = []; const h = []; for (const x of a) { s = [...s, x]; h.push(s); } return h; }'), []);
assert.deepEqual(safe('function f(a) { let o = {}; for (const x of a) o = {...o, [x]: true}; return o; }'), ['js_spread']);
assert.deepEqual(safe('function f(a, o) { for (const x of a) o = {...o, [x]: true}; return o; }'), []);
assert.deepEqual(safe('function f(a) { return a.reduce((acc, x) => [...acc, x], []); }'), ['js_spread']);
assert.deepEqual(safe('function f(a, b) { return a.reduce((acc, x) => [...acc, x], b); }'), []);
// Algorithm suggestions are not measured
assert.deepEqual(safe('function f(a) { for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length; j++) if (a[i] === a[j] && i !== j) return true; return false; }'), []);

// Behaviour check catches a real difference: a helper that changes the array, invisible to static analysis
const hidden = 'function f(a, b) { const r = []; for (const x of a) { if (b.includes(x)) r.push(x); ek(b, x); } return r; }\nfunction ek(b, x) { b.push(x + 1); }';
const hf = analyze(hidden).findings[0];
assert.ok(hf.safe);
const hv = verify(hidden, hf, [[1, 2, 3], [9]]);
assert.equal(hv.status, 'diff'); assert.equal(hv.field, 'value');
// console output and errors are compared too
const logged = 'function f(a, b) { let n = 0; for (const x of a) if (b.includes(x)) { console.log("var", x); n++; } return n; }';
assert.equal(verify(logged, analyze(logged).findings[0], [[1, 2], [2]]).status, 'same');

// Input shapes guessed from the code, and grown from a sample
A = analyze(EXAMPLES_JS['Genişlik öncelikli arama'].src);
assert.ok(!Array.isArray(A.P.sampleInput[0]) && typeof A.P.sampleInput[1] === 'number');
const g = C.makeArgs([C.shapeOf({0: [1, 2], 1: []}), C.shapeOf(0)], 50, 7);
assert.equal(Object.keys(g[0]).length, 50); assert.equal(g[1], 0);
assert.ok(Object.values(g[0]).every(x => Array.isArray(x) && x.every(y => y >= 0 && y < 50)));
const recs = C.makeArgs([C.shapeOf([{id: 1, ad: 'a', puan: 1.5}])], 20, 3, 'unique')[0];
assert.equal(recs.length, 20); assert.equal(new Set(recs.map(r => r.id)).size, 20);
assert.ok(typeof recs[0].ad === 'string' && recs.some(r => !Number.isInteger(r.puan)));
assert.deepEqual(C.makeArgs([C.shapeOf([1]), C.shapeOf([1])], 30, 1, 'random', 'one').map(a => a.length), [1, 30]);
const sorted = C.makeArgs([C.shapeOf([1])], 40, 2, 'sorted')[0];
assert.deepEqual(sorted, [...sorted].sort((a, b) => a - b));
// Same seed, same input; custom input is validated
assert.deepEqual(C.makeArgs([C.shapeOf([1])], 10, 5), C.makeArgs([C.shapeOf([1])], 10, 5));
assert.ok(call({op: 'verify', src: 'function f(a){return a}', alt: 'function f(a){return a}', fname: 'f', k: 2, custom: [[1]]}).__error__.message.includes('2 parametre'));
// Slow calls stop at the cap; runtime errors are reported, not thrown
const slow = call({op: 'bench', src: 'function f(a) { let s = 0; for (let i = 0; i < 3e7; i++) s += i; return s; }', fname: 'f', k: 1, custom: [[1]], queries: 'custom', cap: 0.001});
assert.ok(slow.over);
assert.ok(call({op: 'bench', src: 'function f(a) { return a.nope.x; }', fname: 'f', k: 1, custom: [[1]], queries: 'custom'}).err.startsWith('TypeError'));
assert.equal(call({op: 'meta'}).mode, 'run');
console.log('JavaScript run tests passed.');
