// StructScope laboratory: pure functions behind the phase 6 experiments.
// Each block names the paper it is adapted from. Everything here is deterministic and tested in tests/test_lab.js.

function labRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const labMedian = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };
const labQuantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return NaN; const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };

// ---------------------------------------------------------------------------
// 1) Measured complexity and breaking point (trend-prof, FSE'07; Algorithmic Profiling, PLDI'12):
//    fit t(n) = a + b·g(n) for several cost functions and pick the simplest one that explains the data.
const MODELS = [
  {id: 'O(1)', g: () => 1, rank: 0},
  {id: 'O(log n)', g: n => Math.log2(Math.max(2, n)), rank: 1},
  {id: 'O(n)', g: n => n, rank: 2},
  {id: 'O(n log n)', g: n => n * Math.log2(Math.max(2, n)), rank: 3},
  {id: 'O(n²)', g: n => n * n, rank: 4},
  {id: 'O(n² log n)', g: n => n * n * Math.log2(Math.max(2, n)), rank: 5},
  {id: 'O(n³)', g: n => n * n * n, rank: 6},
];

function fitModel(model, pts) {
  // Weighted least squares on relative error: minimise Σ((a + b·g − t) / t)².
  let s0 = 0, s1 = 0, s2 = 0, y0 = 0, y1 = 0;
  for (const p of pts) { const w = 1 / (p.t * p.t), g = model.g(p.n); s0 += w; s1 += w * g; s2 += w * g * g; y0 += w * p.t; y1 += w * g * p.t; }
  let a, b;
  if (model.rank === 0) { a = y0 / s0; b = 0; }
  else {
    const det = s0 * s2 - s1 * s1;
    a = det ? (y0 * s2 - y1 * s1) / det : 0; b = det ? (s0 * y1 - s1 * y0) / det : 0;
    if (a < 0 || !Number.isFinite(a)) { a = 0; b = y1 / s2; }
    if (b <= 0) return null;
  }
  const rel = pts.map(p => (a + b * model.g(p.n) - p.t) / p.t);
  const err = Math.sqrt(rel.reduce((s, r) => s + r * r, 0) / rel.length);
  return {id: model.id, rank: model.rank, a, b, err, predict: n => a + b * model.g(n)};
}

function logSlope(pts) {
  const xs = pts.map(p => Math.log(p.n)), ys = pts.map(p => Math.log(p.t));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length, my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let sxy = 0, sxx = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  return sxx ? sxy / sxx : 0;
}

function fitComplexity(points) {
  const pts = (points || []).filter(p => p.n > 0 && p.t > 0);
  if (pts.length < 3) return null;
  const fits = MODELS.map(m => fitModel(m, pts)).filter(Boolean).sort((x, y) => x.err - y.err);
  if (!fits.length) return null;
  const best = fits[0];
  // Occam: a simpler model wins when it explains the data almost as well.
  const chosen = [...fits].sort((x, y) => x.rank - y.rank).find(f => f.err <= best.err * 1.3 + 0.03) || best;
  return {model: chosen, fits, slope: logSlope(pts), nmax: Math.max(...pts.map(p => p.n)), nmin: Math.min(...pts.map(p => p.n)), quality: chosen.err < 0.15 ? 'iyi' : chosen.err < 0.35 ? 'orta' : 'zayıf'};
}

// Smallest n at which the fitted curve reaches `seconds`. Returns 0 when it already does at n = 1.
function breakingPoint(model, seconds, nmax = 1e13) {
  if (!model) return null;
  if (model.predict(1) >= seconds) return 0;
  if (model.predict(nmax) < seconds) return Infinity;
  let lo = 0, hi = Math.log(nmax);
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (model.predict(Math.exp(mid)) >= seconds) hi = mid; else lo = mid; }
  return Math.ceil(Math.exp(hi));
}

function roundNice(n) {
  if (!Number.isFinite(n) || n <= 0) return n;
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 1));
  return Math.round(n / p) * p;
}

// ---------------------------------------------------------------------------
// 2) Statistics for "is this benchmark lying?" (Stabilizer, ASPLOS'13; Mytkowicz et al., ASPLOS'09).
function normalCdf(z) {
  // Abramowitz–Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

// Two-sided Mann–Whitney U test with tie correction (normal approximation).
function mannWhitney(a, b) {
  const all = a.map(v => [v, 0]).concat(b.map(v => [v, 1])).sort((x, y) => x[0] - y[0]);
  const ranks = new Array(all.length);
  let tie = 0;
  for (let i = 0; i < all.length;) {
    let j = i; while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++;
    const r = (i + j) / 2 + 1; for (let k = i; k <= j; k++) ranks[k] = r;
    const c = j - i + 1; tie += c * c * c - c; i = j + 1;
  }
  const n1 = a.length, n2 = b.length, N = n1 + n2;
  const r1 = all.reduce((s, x, i) => s + (x[1] === 0 ? ranks[i] : 0), 0);
  const u = r1 - n1 * (n1 + 1) / 2;
  const mu = n1 * n2 / 2, sigma = Math.sqrt(n1 * n2 / 12 * ((N + 1) - tie / (N * (N - 1))));
  if (!sigma) return {u, p: 1};
  const z = (Math.abs(u - mu) - 0.5) / sigma;
  return {u, p: Math.min(1, 2 * (1 - normalCdf(Math.max(0, z))))};
}

// Bootstrap 95% interval for median(a) / median(b).
function bootstrapRatio(a, b, iters = 2000, seed = 7) {
  const r = labRng(seed), pick = xs => { const o = new Array(xs.length); for (let i = 0; i < xs.length; i++) o[i] = xs[(r() * xs.length) | 0]; return o; };
  const ratios = [];
  for (let i = 0; i < iters; i++) ratios.push(labMedian(pick(a)) / labMedian(pick(b)));
  return {ratio: labMedian(a) / labMedian(b), lo: labQuantile(ratios, 0.025), hi: labQuantile(ratios, 0.975)};
}

// Verdict for "a vs b" where ratio > 1 means b is faster.
function compareSamples(a, b, opts = {}) {
  const ci = bootstrapRatio(a, b, opts.iters || 2000, opts.seed || 7), mw = mannWhitney(a, b);
  const excludesOne = ci.lo > 1 || ci.hi < 1;
  const practical = Math.abs(ci.ratio - 1) >= (opts.minEffect ?? 0.05);
  const significant = mw.p < 0.05 && excludesOne;
  const noise = (xs) => (labQuantile(xs, 0.9) - labQuantile(xs, 0.1)) / labMedian(xs);
  return {...ci, p: mw.p, significant, practical, verdict: significant && practical ? 'real' : significant ? 'tiny' : 'noise', noiseA: noise(a), noiseB: noise(b)};
}

// ---------------------------------------------------------------------------
// 3) Crossover finder (CollectionSwitch, CGO'18: the best collection depends on size).
//    points: [{n, ratio}] with ratio = original / alternative. Returns the bracket where the
//    alternative starts to win for good.
function crossoverBracket(points) {
  const pts = [...points].sort((x, y) => x.n - y.n);
  if (!pts.length) return null;
  if (pts.every(p => p.ratio > 1)) return {always: 'alt', lo: null, hi: pts[0].n};
  if (pts.every(p => p.ratio <= 1)) return {always: 'orig', lo: pts.at(-1).n, hi: null};
  if (pts.at(-1).ratio <= 1) return {always: 'orig', lo: pts.at(-1).n, hi: null};
  let i = pts.length - 1;
  while (i > 0 && pts[i - 1].ratio > 1) i--;
  return {always: null, lo: pts[i - 1].n, hi: pts[i].n};
}

// ---------------------------------------------------------------------------
// 4) Worst-case input hunter (PerfFuzz, ISSTA'18; Singularity, FSE'18; Badger, ISSTA'18).
//    Instead of one concrete input, a size-independent *recipe* is searched, so the worst pattern
//    can be regenerated at any size and its growth measured (Singularity's input patterns).
const HUNT_BASES = {
  random: {label: 'rastgele değerler'},
  unique: {label: 'hepsi farklı'},
  few: {label: 'çok tekrar eden (5 farklı değer)'},
  same: {label: 'hepsi aynı değer'},
  sorted: {label: 'artan sıralı'},
  desc: {label: 'azalan sıralı'},
  pipe: {label: 'önce artan sonra azalan (dağ)'},
};
const HUNT_OPS = {
  sortAsc: {label: 'artan sırala'}, sortDesc: {label: 'azalan sırala'}, reverse: {label: 'ters çevir'},
  disjoint: {label: 'diğer listelerle ortak eleman bırakma'}, copyOf: {label: 'başka bir listeyle aynı yap'},
  tailHits: {label: 'eşleşmeleri sona taşı'}, zigzag: {label: 'büyük-küçük dönüşümlü'}, dupes: {label: 'tekrarları artır'},
};

function huntBase(base, n, rnd) {
  const a = new Array(n);
  switch (base) {
    case 'unique': for (let i = 0; i < n; i++) a[i] = i; for (let i = n - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } break;
    case 'few': for (let i = 0; i < n; i++) a[i] = (rnd() * 5) | 0; break;
    case 'same': a.fill(7); break;
    case 'sorted': for (let i = 0; i < n; i++) a[i] = i; break;
    case 'desc': for (let i = 0; i < n; i++) a[i] = n - i; break;
    case 'pipe': for (let i = 0; i < n; i++) a[i] = i < n / 2 ? i * 2 : (n - i) * 2 - 1; break;
    default: for (let i = 0; i < n; i++) a[i] = (rnd() * 2 * n) | 0;
  }
  return a;
}

function huntApply(arrs, op, rnd) {
  const p = op.p, a = arrs[p];
  if (!a) return;
  switch (op.op) {
    case 'sortAsc': a.sort((x, y) => x - y); break;
    case 'sortDesc': a.sort((x, y) => y - x); break;
    case 'reverse': a.reverse(); break;
    case 'disjoint': { const shift = 10 * (a.length + 10) * (p + 1); for (let i = 0; i < a.length; i++) a[i] += shift; break; }
    case 'copyOf': { const q = arrs[op.q]; if (q && q !== a) for (let i = 0; i < a.length; i++) a[i] = q[i % (q.length || 1)] ?? 0; break; }
    case 'tailHits': {
      // Elements that also appear in another list go to the end: every lookup scans almost everything.
      const others = new Set(arrs.filter((_, i) => i !== p).flat());
      const miss = a.filter(x => !others.has(x)), hit = a.filter(x => others.has(x));
      a.splice(0, a.length, ...miss, ...hit); break;
    }
    case 'zigzag': { const s = [...a].sort((x, y) => x - y); for (let i = 0, lo = 0, hi = s.length - 1; i < a.length; i++) a[i] = i % 2 ? s[lo++] : s[hi--]; break; }
    case 'dupes': for (let i = 0; i < a.length; i++) if (rnd() < 0.5) a[i] = a[(rnd() * a.length) | 0]; break;
  }
}

function huntMaterialize(recipe, n, k, seed = 1) {
  const rnd = labRng(seed);
  const arrs = Array.from({length: k}, (_, p) => huntBase(recipe.bases[p] || recipe.bases[0], Math.max(1, recipe.sizes?.[p] ? Math.max(1, Math.round(n * recipe.sizes[p])) : n), rnd));
  for (const op of recipe.ops) huntApply(arrs, op, rnd);
  return arrs;
}

const huntKey = r => JSON.stringify([r.bases, r.ops.map(o => [o.op, o.p, o.q ?? null])]);

function huntSeeds(k) {
  const out = [];
  for (const b of Object.keys(HUNT_BASES)) out.push({bases: Array(k).fill(b), ops: []});
  if (k > 1) {
    out.push({bases: Array(k).fill('unique'), ops: [{op: 'disjoint', p: 0}]});
    out.push({bases: Array(k).fill('unique'), ops: [{op: 'disjoint', p: k - 1}]});
    out.push({bases: Array(k).fill('random'), ops: [{op: 'copyOf', p: 1, q: 0}]});
    out.push({bases: Array(k).fill('unique'), ops: [{op: 'copyOf', p: 1, q: 0}, {op: 'reverse', p: 1}]});
  }
  return out;
}

function huntMutate(recipe, rnd, k) {
  const r = {bases: [...recipe.bases], ops: recipe.ops.map(o => ({...o}))};
  const opNames = Object.keys(HUNT_OPS).filter(o => k > 1 || !['disjoint', 'copyOf', 'tailHits'].includes(o));
  const pick = xs => xs[(rnd() * xs.length) | 0];
  const choice = rnd();
  if (choice < 0.3) r.bases[(rnd() * k) | 0] = pick(Object.keys(HUNT_BASES));
  else if (choice < 0.75 || !r.ops.length) {
    if (r.ops.length >= 4) r.ops.shift();
    const op = {op: pick(opNames), p: (rnd() * k) | 0};
    if (op.op === 'copyOf') { if (k < 2) return r; op.q = (op.p + 1 + ((rnd() * (k - 1)) | 0)) % k; }
    r.ops.push(op);
  } else r.ops.splice((rnd() * r.ops.length) | 0, 1);
  return r;
}

// Human-readable description of what the found worst input looks like (Singularity's "pattern").
function describeArrays(arrs) {
  return arrs.map((a, p) => {
    const parts = [];
    const n = a.length, distinct = new Set(a).size;
    let up = 0, down = 0;
    for (let i = 1; i < n; i++) { if (a[i] > a[i - 1]) up++; else if (a[i] < a[i - 1]) down++; }
    const steps = Math.max(1, n - 1);
    if (distinct === 1 && n > 1) parts.push('hepsi aynı değer');
    else if (up / steps > 0.95) parts.push('artan sıralı');
    else if (down / steps > 0.95) parts.push('azalan sıralı');
    else if (n > 3 && up / steps > 0.4 && down / steps > 0.4 && (() => { const m = a.indexOf(Math.max(...a)); return m > 0 && m < n - 1 && a.slice(0, m).every((x, i) => i === 0 || x >= a[i - 1]); })()) parts.push('önce artan sonra azalan');
    else parts.push('karışık sıralı');
    if (distinct > 1) parts.push(distinct === n ? 'tekrar yok' : distinct <= Math.max(5, n * 0.05) ? `çok tekrar (${distinct} farklı değer)` : `kısmen tekrar (%${Math.round(100 * (1 - distinct / n))})`);
    const rel = [];
    arrs.forEach((b, q) => {
      if (q === p) return;
      const sb = new Set(b), hits = a.filter(x => sb.has(x)).length;
      const share = n ? hits / n : 0;
      if (share === 0) rel.push(`${q + 1}. parametreyle hiç ortak eleman yok`);
      else if (share === 1) rel.push(`tüm elemanları ${q + 1}. parametrede de var`);
      else if (n > 4) {
        const firstHit = a.findIndex(x => sb.has(x));
        rel.push(`%${Math.round(share * 100)}'i ${q + 1}. parametrede de var${firstHit > n * 0.7 ? ' (ortak olanlar sonda)' : ''}`);
      }
    });
    return {param: p, n, text: parts.concat(rel).join(', ')};
  });
}

// ---------------------------------------------------------------------------
// 5) Structure internals: simplified models of CPython's set table and deque blocks.
class SetModel {
  constructor() { this.size = 8; this.slots = new Array(8).fill(null); this.fill = 0; }
  _probe(h, key) {
    const mask = this.size - 1; let i = (h >>> 0) & mask, probes = 1;
    while (this.slots[i] !== null && this.slots[i].key !== key) { i = (i + 1) & mask; probes++; }
    return {slot: i, probes};
  }
  lookup(h, key) { const r = this._probe(h, key); return {...r, found: this.slots[r.slot] !== null}; }
  insert(h, key) {
    const r = this._probe(h, key);
    if (this.slots[r.slot] !== null) return {...r, added: false, resized: null};
    this.slots[r.slot] = {h: h >>> 0, key}; this.fill++;
    let resized = null;
    if (this.fill * 5 >= (this.size - 1) * 3) {
      const target = this.fill <= 50000 ? this.fill * 4 : this.fill * 2;
      let size = 8; while (size <= target) size <<= 1;
      const old = this.slots.filter(Boolean), from = this.size;
      this.size = size; this.slots = new Array(size).fill(null); this.fill = 0;
      for (const e of old) { const p = this._probe(e.h, e.key); this.slots[p.slot] = e; this.fill++; }
      resized = {from, to: size};
    }
    return {...r, slot: resized ? this._probe(h, key).slot : r.slot, added: true, resized};
  }
  remove(h, key) { const r = this._probe(h, key); if (this.slots[r.slot] === null) return {...r, removed: false}; this.slots[r.slot] = {h: r.slot, key: '\u0000dummy', dummy: true}; return {...r, removed: true}; }
}

class DequeModel {
  // CPython: 64-slot blocks in a doubly linked list; a new deque starts in the middle of one block.
  constructor(n = 0) { this.BLOCK = 64; this.blocks = 1; this.left = 32; this.right = 31; for (let i = 0; i < n; i++) this.append(); }
  get length() { return (this.blocks - 1) * this.BLOCK + this.right - this.left + 1; }
  append() { this.right++; if (this.right === this.BLOCK) { this.blocks++; this.right = 0; return {newBlock: true}; } return {}; }
  appendleft() { this.left--; if (this.left < 0) { this.blocks++; this.left = this.BLOCK - 1; return {newBlock: true}; } return {}; }
  popleft() { this.left++; if (this.left === this.BLOCK && this.blocks > 1) { this.blocks--; this.left = 0; return {freedBlock: true}; } return {}; }
  pop() { this.right--; if (this.right < 0 && this.blocks > 1) { this.blocks--; this.right = this.BLOCK - 1; return {freedBlock: true}; } return {}; }
}

// Work units of one recorded operation: element comparisons + moved elements + hash computations.
const opWork = e => (e.cmp || 0) + (e.shift || 0) + (e.t === 'list' || e.t === 'deque' ? 0 : (e.op === 'build' ? 0 : 1)) + (e.op === 'build' ? e.n : 0) + (e.op === 'iter' ? e.n : 0);

// ---------------------------------------------------------------------------
// 6) Workload-based selection (Brainy, PLDI'11; CollectionSwitch, CGO'18):
//    cost = Σ (operation count × per-operation cost measured on this device at this size).
const SELECT_OPS = ['in', 'append', 'pop0', 'insert0', 'count', 'index', 'remove', 'pop', 'iter', 'sum', 'min', 'max', 'sorted'];
function opCost(cal, kind, op, n) {
  const row = cal.cost[kind]?.[op];
  if (!row) return null;
  const xs = cal.sizes.map(Math.log), x = Math.log(Math.max(1, n));
  if (x <= xs[0]) return row[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const w = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return Math.exp(Math.log(row[i - 1]) * (1 - w) + Math.log(row[i]) * w); }
  // Beyond the largest calibrated size: extrapolate with the last segment's slope.
  const k = xs.length - 1, slope = (Math.log(row[k]) - Math.log(row[k - 1])) / (xs[k] - xs[k - 1]);
  return Math.exp(Math.log(row[k]) + slope * (x - xs[k]));
}
function predictStructures(profile, n, cal) {
  const used = Object.entries(profile).filter(([op, c]) => c > 0 && op !== 'extend' && op !== 'sort' && op !== 'clear' && op !== 'reverse');
  const out = [];
  for (const kind of Object.keys(cal.cost)) {
    let total = 0, missing = [];
    for (const [op, count] of used) {
      const key = op === 'insert' ? null : op;
      const c = key ? opCost(cal, kind, key, n) : (kind === 'list' || kind === 'deque' ? opCost(cal, kind, 'insert0', n) : null);
      if (c == null) missing.push(op); else total += c * count;
    }
    out.push({kind, total: missing.length ? null : total, missing, note: cal.notes?.[kind] || ''});
  }
  const ok = out.filter(o => o.total != null).sort((a, b) => a.total - b.total);
  return {rows: out, best: ok[0] || null};
}

// ---------------------------------------------------------------------------
// 7) "What if this line were faster?" (Coz, SOSP'15). In single-threaded code the virtual
//    speedup reduces to Amdahl's law over the measured line shares.
function amdahl(share, factor) {
  if (!(factor > 0)) return 1;
  return 1 / ((1 - share) + share / factor);
}

// ---------------------------------------------------------------------------
// 8) Performance time machine helpers.
function parseRepoInput(text) {
  const s = String(text || '').trim().replace(/\.git$/, '');
  let m = s.match(/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(?:blob|tree)\/([^/]+)\/(.+))?/);
  if (m) return {owner: m[1], repo: m[2], branch: m[3] || null, path: m[4] || null};
  m = s.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? {owner: m[1], repo: m[2], branch: null, path: null} : null;
}

// versions: oldest first, each {samples:[...]} (or {error}). Marks each change and finds the culprit.
function timeline(versions) {
  const out = versions.map(v => ({...v, median: v.samples?.length ? labMedian(v.samples) : null}));
  let prev = null;
  for (const v of out) {
    if (v.median != null && prev) {
      const c = compareSamples(v.samples, prev.samples, {iters: 800});
      v.change = {ratio: v.median / prev.median, lo: c.lo, hi: c.hi, p: c.p, significant: c.significant && Math.abs(v.median / prev.median - 1) > 0.1};
    }
    if (v.median != null) prev = v;
  }
  const slow = out.filter(v => v.change?.significant && v.change.ratio > 1.2).sort((a, b) => b.change.ratio - a.change.ratio);
  const fast = out.filter(v => v.change?.significant && v.change.ratio < 1 / 1.2).sort((a, b) => a.change.ratio - b.change.ratio);
  return {versions: out, culprit: slow[0] || null, fix: fast[0] || null};
}

if (typeof module !== 'undefined') module.exports = {labRng, labMedian, labQuantile, MODELS, fitComplexity, breakingPoint, roundNice, mannWhitney, bootstrapRatio, compareSamples, crossoverBracket,
  HUNT_BASES, HUNT_OPS, huntMaterialize, huntSeeds, huntMutate, huntKey, describeArrays, SetModel, DequeModel, opWork, opCost, predictStructures, amdahl, parseRepoInput, timeline};
