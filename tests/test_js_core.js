// JavaScript core: pattern detection. Acorn comes from javascript/vendor/parsers.js; no npm install needed.
const assert = require('assert');
const C = require('../javascript/core.js');
const {EXAMPLES_JS} = require('../js/examples_js.js');
const {META, explain} = require('../js/logic.js');
const analyze = src => JSON.parse(C.dispatch(JSON.stringify({op: 'analyze', src})));
const kinds = src => analyze(src).findings.map(f => `${f.kind}:${f.name}`);

// Every gallery example finds exactly its pattern, with an explanation and a suggestion
const expected = {'Siparişe kullanıcı ekle': 'js_lookup', 'Ortak elemanlar': 'js_includes', 'Kategori sayımı': 'js_count',
  'Genişlik öncelikli arama': 'js_shift', 'reduce ile nesne kurma': 'js_spread', 'Toplamı hedef olan çift': 'nestedpair', 'Puanları normalleştir': 'aggloop'};
for (const [name, e] of Object.entries(EXAMPLES_JS)) {
  const r = analyze(e.src);
  assert.equal(r.mode, 'run'); assert.equal(r.lang, 'javascript');
  assert.deepEqual(r.findings.map(f => f.kind), [expected[name]], name);
  const f = r.findings[0];
  assert.ok(META[f.kind] && explain(f).includes('satır ' + f.lineNos[0]), name);
  assert.ok(f.examples[0].after.length > 10, name);
  // Every example but the algorithm-only pair search gets a measurable alternative.
  assert.equal(f.safe, f.kind !== 'nestedpair', name);
  assert.equal(r.P.params.length, e.input.length, name);
}

// Membership: indexOf compared with -1, Set/strings are not flagged, outside a loop is fine
assert.deepEqual(kinds('const r = a.filter(x => b.indexOf(x) !== -1);'), ['js_includes:b']);
assert.deepEqual(kinds('const s = new Set(b); for (const x of a) if (s.has(x) || s.includes(x)) n++;'), []);
assert.deepEqual(kinds('const ad = "Ali"; for (const k of ks) if (ad.includes(k)) n++;'), []);
assert.deepEqual(kinds('for (const k of ks) if (metin.includes("a")) n++;'), []);
assert.deepEqual(kinds('if (b.includes(x)) n++;'), []);
assert.deepEqual(kinds('const konum = qs.map(q => liste.indexOf(q));'), ['js_indexof:liste']);
// The loop's own variable is not a constant
assert.deepEqual(kinds('for (const satir of m) { const x = Math.max(...satir); }'), []);
assert.deepEqual(kinds('for (const x of v) { v.push(1); const m = Math.max(...v); }'), []);
assert.deepEqual(kinds('const o = p.map(x => x / Math.max(...p));'), ['aggloop:p']);
// Sorting inside a loop, unless the loop changes the array
assert.deepEqual(kinds('for (const q of qs) { const s = [...a].sort(); r.push(s[q]); }'), ['sortinloop:a']);
assert.deepEqual(kinds('for (const q of qs) { a.push(q); a.sort(); }'), []);
// Spread / concat copies
assert.deepEqual(kinds('let s = []; for (const x of v) { s = [...s, x]; }'), ['js_spread:s']);
assert.deepEqual(kinds('let s = []; for (const x of v) { s = s.concat([x]); }'), ['js_spread:s']);
assert.deepEqual(kinds('const o = v.reduce((acc, x) => ({...acc, [x.id]: x}), {});'), ['js_spread:acc']);
// Unshift, nested pair (equality), class methods and arrow functions
assert.deepEqual(kinds('for (const x of v) r.unshift(x);'), ['js_unshift:r']);
assert.deepEqual(kinds('class K { tekrar(a) { for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] === a[j]) return true; return false; } }'), ['nestedpair:a']);
const pair = analyze('const f = (a, t) => { for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length; j++) if (a[i] + a[j] === t) return 1; };').findings[0];
assert.equal(pair.variant, 'sum'); assert.ok(pair.examples[0].after.includes('t - eleman')); assert.equal(pair.where, 'f');

// Friendly syntax errors, TypeScript hint, unsupported ops
let r = analyze('function f(a) {\n  for (const x of a {\n  }\n}');
assert.equal(r.__error__.line, 2); assert.ok(r.__error__.message.startsWith('Satır 2: Beklenmeyen simge'));
r = analyze('function f(a: number[], b: number[]): number { let n = 0; for (const x of a) if (b.includes(x)) n++; return n; }');
assert.equal(r.mode, 'static'); assert.equal(r.dialect, 'ts'); assert.deepEqual(r.findings.map(f => f.kind), ['js_includes']);
assert.ok(r.modeReason.includes('TypeScript'));
assert.ok(analyze('   ').__error__.message.includes('boş'));
assert.ok(JSON.parse(C.dispatch('{"op":"trace"}')).__error__.message.includes('desteklenmiyor'));
assert.equal(JSON.parse(C.dispatch('{"op":"meta"}')).language, 'JavaScript');
console.log('JavaScript core tests passed.');
