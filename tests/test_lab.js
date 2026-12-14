const assert = require('node:assert/strict');
const L = require('../js/lab_logic.js');

// Measured complexity: the generating model is recovered and the breaking point is solved.
const quad = [100, 200, 400, 800, 1600, 3200].map(n => ({n, t: 2e-4 + 1e-9 * n * n}));
const fq = L.fitComplexity(quad);
assert.equal(fq.model.id, 'O(n²)');
const bp = L.breakingPoint(fq.model, 1);
assert.ok(Math.abs(bp - Math.sqrt((1 - 2e-4) / 1e-9)) / bp < 0.01, String(bp));
assert.equal(L.fitComplexity([100, 200, 400, 800, 1600].map(n => ({n, t: 3e-6 * n}))).model.id, 'O(n)');
assert.equal(L.fitComplexity([100, 200, 400, 800, 1600].map(n => ({n, t: 1e-7 * n * Math.log2(n)}))).model.id, 'O(n log n)');
assert.equal(L.fitComplexity([{n: 1, t: 1}]), null);
assert.equal(L.breakingPoint(L.fitComplexity([100, 200, 400, 800].map(n => ({n, t: 1e-3}))).model, 1), Infinity);
assert.equal(L.roundNice(48213), 48000);

// Statistics: clearly different samples are significant, identical distributions are not.
const r = L.labRng(3), noise = m => Array.from({length: 15}, () => m * (1 + (r() - 0.5) * 0.1));
const fast = noise(1), slow = noise(3);
const c = L.compareSamples(slow, fast);
assert.equal(c.verdict, 'real'); assert.ok(c.lo > 2.5 && c.hi < 3.5, JSON.stringify(c));
const aa = L.compareSamples(noise(1), noise(1));
assert.notEqual(aa.verdict, 'real');
assert.ok(L.mannWhitney([1, 2, 3], [1, 2, 3]).p > 0.5);

// Crossover bracket
assert.deepEqual(L.crossoverBracket([{n: 1, ratio: .5}, {n: 2, ratio: .8}, {n: 4, ratio: 1.3}, {n: 8, ratio: 2}]), {always: null, lo: 2, hi: 4});
assert.equal(L.crossoverBracket([{n: 1, ratio: 1.5}, {n: 2, ratio: 2}]).always, 'alt');
assert.equal(L.crossoverBracket([{n: 1, ratio: .5}, {n: 2, ratio: 1.2}, {n: 4, ratio: .9}]).always, 'orig');

// Worst-case recipes are size independent and reproducible.
const rec = {bases: ['unique', 'unique'], ops: [{op: 'disjoint', p: 0}, {op: 'sortDesc', p: 1}]};
const a1 = L.huntMaterialize(rec, 50, 2, 1), a2 = L.huntMaterialize(rec, 50, 2, 1), big = L.huntMaterialize(rec, 400, 2, 1);
assert.deepEqual(a1, a2); assert.equal(big[0].length, 400);
const d = L.describeArrays(a1);
assert.match(d[0].text, /hiç ortak eleman yok/); assert.match(d[1].text, /azalan sıralı/); assert.match(d[1].text, /tekrar yok/);
assert.match(L.describeArrays([[3, 3, 3]])[0].text, /hepsi aynı/);
const rnd = L.labRng(9); let m = rec; for (let i = 0; i < 50; i++) { m = L.huntMutate(m, rnd, 2); assert.ok(m.ops.length <= 4); L.huntMaterialize(m, 20, 2, 1); }
assert.ok(L.huntSeeds(2).length > L.huntSeeds(1).length);

// Set model: CPython sizes 8 → 32 → 128 while growing one by one.
const s = new L.SetModel(); const sizes = new Set();
for (let i = 0; i < 40; i++) { s.insert(i, String(i)); sizes.add(s.size); }
assert.deepEqual([...sizes], [8, 32, 128]);
assert.equal(s.lookup(5, '5').found, true); assert.equal(s.lookup(999, '999').found, false);
const dq = new L.DequeModel(); for (let i = 0; i < 40; i++) dq.append(); assert.equal(dq.length, 40); assert.equal(dq.blocks, 2);
for (let i = 0; i < 40; i++) dq.popleft(); assert.equal(dq.length, 0);

// Selector: membership-heavy workloads prefer set.
const cal = {sizes: [16, 256, 4096], cost: {list: {in: [1e-7, 1e-6, 1e-5], append: [5e-8, 5e-8, 5e-8]}, set: {in: [5e-8, 5e-8, 5e-8], append: [8e-8, 8e-8, 8e-8]}}, notes: {}};
assert.equal(L.predictStructures({in: 1000, append: 10}, 1000, cal).best.kind, 'set');
assert.equal(L.predictStructures({in: 10, pop0: 5}, 1000, cal).best, null);
{ const want = 1e-5 * 2 ** (Math.log(10) / Math.log(16)); assert.ok(Math.abs(L.opCost(cal, 'list', 'in', 8192) - want) / want < 1e-6); }

// Amdahl / virtual speedup
assert.equal(L.amdahl(0.5, Infinity), 2);
assert.ok(Math.abs(L.amdahl(0.8, 2) - 1 / 0.6) < 1e-9);

// Time machine helpers
assert.deepEqual(L.parseRepoInput('https://github.com/busetutal/StructScope/blob/main/examples/a.py'), {owner: 'busetutal', repo: 'StructScope', branch: 'main', path: 'examples/a.py'});
assert.deepEqual(L.parseRepoInput('a/b'), {owner: 'a', repo: 'b', branch: null, path: null});
assert.equal(L.parseRepoInput('nonsense'), null);
const tl = L.timeline([{sha: 'a', samples: noise(1)}, {sha: 'b', samples: noise(1)}, {sha: 'c', samples: noise(8)}, {sha: 'd', samples: noise(8)}]);
assert.equal(tl.culprit.sha, 'c'); assert.equal(tl.fix, null);
console.log('test_lab: ok');
