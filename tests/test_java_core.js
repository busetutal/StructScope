// Java core: pattern finding, certain/possible typing, false-positive guards and the JSON protocol.
const assert = require('assert');
const core = require('../java/core.js');
const kinds = src => core.analyze(src).findings.map(f => f.kind + (f.certain ? '' : '?'));
const wrap = body => `import java.util.*;\nclass C {\n${body}\n}`;

// Every example in the gallery finds its pattern.
const fs = require('fs');
global.EXAMPLES_JAVA = null;
eval(fs.readFileSync(__dirname + '/../js/examples_java.js', 'utf8').replace('const EXAMPLES_JAVA', 'EXAMPLES_JAVA'));
const expected = {'Siparişe kullanıcı ekle': 'java_lookup', 'Ortak elemanlar': 'java_contains', 'Genişlik öncelikli arama': 'java_remove0', 'CSV satırı üret': 'java_strconcat',
  'Kelime sıklığı': 'java_count', 'Bağlı listede indeks': 'java_linkedget', 'Hedef toplamlı çift': 'nestedpair'};
for (const [name, e] of Object.entries(EXAMPLES_JAVA)) assert.deepEqual(kinds(e.src), [expected[name]], name);

// contains: certain for List/ArrayList/Deque, possible for Collection or undeclared, skipped for Set and String.
assert.deepEqual(kinds(wrap('void f(List<Integer> a, int[] b) { for (int x : b) if (a.contains(x)) {} }')), ['java_contains']);
assert.deepEqual(kinds(wrap('void f(ArrayDeque<Integer> a, int[] b) { for (int x : b) if (a.contains(x)) {} }')), ['java_contains']);
assert.deepEqual(kinds(wrap('void f(Collection<Integer> a, int[] b) { for (int x : b) if (a.contains(x)) {} }')), ['java_contains?']);
assert.deepEqual(kinds(wrap('void f(int[] b) { for (int x : b) if (gelen.contains(x)) {} }')), ['java_contains?']);
assert.deepEqual(kinds(wrap('void f(Set<Integer> a, int[] b) { for (int x : b) if (a.contains(x)) {} }')), []);
assert.deepEqual(kinds(wrap('void f(String s, String[] b) { for (String x : b) if (s.contains(x)) {} }')), []);
assert.deepEqual(kinds(wrap('void f(int[] b) { for (int x : b) if (Sabitler.SAYILAR.contains(x)) {} }')), [], 'unknown constants of other classes');
assert.deepEqual(kinds(wrap('void f(List<String> a) { if (a.contains("x")) {} }')), [], 'outside a loop');
assert.deepEqual(kinds(wrap('void f(List<List<Integer>> g) { for (List<Integer> r : g) if (r.contains(1)) {} }')), [], 'the loop variable changes every turn');
assert.deepEqual(kinds(wrap('void f(List<Integer> a, int[] b) { for (int x : b) if (a.indexOf(x) != -1) {} }')), ['java_contains']);
assert.deepEqual(kinds(wrap('void f(List<Integer> a, int[] b) { for (int x : b) use(a.indexOf(x)); }')), ['java_indexof']);
// Fields, `this.` and a growing list
let f = core.analyze(wrap('private final List<String> gorulen = new ArrayList<>();\nvoid f(String[] b) { for (String x : b) if (!this.gorulen.contains(x)) gorulen.add(x); }')).findings[0];
assert.equal(f.kind, 'java_contains'); assert.ok(f.grows && f.examples[0].after.includes('Set<String>'));

// remove(0) / add(0, x): certain for ArrayList, possible for List (could be LinkedList), skipped for LinkedList.
assert.deepEqual(kinds(wrap('void f() { List<Integer> q = new ArrayList<>(); while (!q.isEmpty()) q.remove(0); }')), ['java_remove0']);
assert.deepEqual(kinds(wrap('void f(List<Integer> q) { while (!q.isEmpty()) q.remove(0); }')), ['java_remove0?']);
assert.deepEqual(kinds(wrap('void f() { LinkedList<Integer> q = new LinkedList<>(); while (!q.isEmpty()) q.remove(0); }')), []);
assert.deepEqual(kinds(wrap('void f(int[] a) { ArrayList<Integer> r = new ArrayList<>(); for (int x : a) r.add(0, x); }')), ['java_add0']);
// LinkedList.get(i) in an indexed loop; List declared with a LinkedList implementation counts too.
assert.deepEqual(kinds(wrap('long f() { List<Integer> a = new LinkedList<>(); long t = 0; for (int i = 0; i < a.size(); i++) t += a.get(i); return t; }')), ['java_linkedget']);
assert.deepEqual(kinds(wrap('long f(ArrayList<Integer> a) { long t = 0; for (int i = 0; i < a.size(); i++) t += a.get(i); return t; }')), []);

// Lookups and counts by key
assert.deepEqual(kinds(wrap('void f(List<O> os, List<U> us) { for (O o : os) { for (U u : us) { if (u.getId() == o.getUid()) { o.u = u; break; } } } }')), ['java_lookup']);
assert.deepEqual(kinds(wrap('void f(List<O> os, List<U> us) { for (O o : os) { int n = 0; for (U u : us) if (u.getName().equals(o.getName())) n++; } }')), ['java_count']);
assert.deepEqual(kinds(wrap('void f(List<O> os, List<U> us) { for (O o : os) { for (U u : us) { if (u.getId() == 5) break; } } }')), [], 'the searched key does not depend on the outer loop');
assert.deepEqual(kinds(wrap('void f(List<O> os, List<U> us) { os.forEach(o -> { boolean v = us.stream().anyMatch(u -> u.id.equals(o.id)); }); }')), ['java_lookup']);
assert.deepEqual(kinds(wrap('void f(List<O> os, List<U> us) { for (O o : os) { long c = us.stream().filter(u -> u.tip == o.tip).count(); } }')), ['java_count']);
assert.deepEqual(kinds(wrap('void f(List<O> os, List<U> us) { for (O o : os) { var l = us.stream().filter(u -> u.tip == o.tip).collect(Collectors.toList()); } }')), [], 'filter that collects all matches');
f = core.analyze(wrap('void f(List<O> os, List<U> us) { for (O o : os) { U k = us.stream().filter(u -> u.getId() == o.getUid()).findFirst().orElse(null); } }')).findings[0];
assert.ok(f.examples[0].after.includes('u.getId()') && f.examples[0].after.includes('o.getUid()'), f.examples[0].after);

// Strings, removeAll, sorting, aggregates
assert.deepEqual(kinds(wrap('String f(List<String> a) { String s = ""; for (String x : a) s += x; return s; }')), ['java_strconcat']);
assert.deepEqual(kinds(wrap('String f(List<String> a) { String s = ""; for (String x : a) s = s + x; return s; }')), ['java_strconcat']);
assert.deepEqual(kinds(wrap('void f(List<String> a) { for (String x : a) { String s = ""; s += x; } }')), [], 'reset every turn');
assert.deepEqual(kinds(wrap('void f(List<Integer> a, List<Integer> b) { a.removeAll(b); }')), ['java_removeall']);
assert.deepEqual(kinds(wrap('void f(List<Integer> a, Set<Integer> b) { a.retainAll(b); }')), []);
assert.deepEqual(kinds(wrap('void f(List<Integer> v, int[] y) { for (int x : y) { v.add(x); Collections.sort(v); } }')), ['java_addsort']);
assert.deepEqual(kinds(wrap('void f(List<Integer> v, int[] y) { for (int x : y) { Collections.sort(v); use(v.get(0) + x); } }')), ['sortinloop']);
assert.deepEqual(kinds(wrap('void f(Integer[] v, int[] r, int n) { for (int k = 1; k < n; k *= 2) { Arrays.sort(v, (a, b) -> r[a] - r[b]); r[0] = k; } }')), [], 'comparator reads values changed in the loop');
assert.deepEqual(kinds(wrap('void f(List<Integer> v, int[] y) { for (int x : y) use(x * Collections.max(v)); }')), ['aggloop']);
assert.deepEqual(kinds(wrap('void f(List<Integer> v, int[] y) { for (int x : y) use(x / v.stream().mapToInt(i -> i).sum()); }')), ['aggloop']);
// Nested loops over the same data: only when they compare (sum or equality); matrix loops are left alone.
assert.deepEqual(kinds(wrap('boolean f(int[] a) { for (int i = 0; i < a.length; i++) for (int j = i + 1; j < a.length; j++) if (a[i] == a[j]) return true; return false; }')), ['nestedpair']);
assert.deepEqual(kinds(wrap('void f(double[][] m) { for (int i = 0; i < m.length; i++) for (int j = 0; j < m.length; j++) m[i][j] *= 2; }')), []);

// Structure: names, Java syntax (generics, lambdas, text blocks, records, anonymous classes, labels)
const big = `package a.b;
import java.util.*;
@SuppressWarnings("unchecked")
public final class Big<T extends Comparable<T>> {
  record P(int x, int y) { P { if (x < 0) throw new IllegalArgumentException(); } }
  enum Renk { KIRMIZI, MAVI; Renk sonraki() { return values()[(ordinal() + 1) % 2]; } }
  private static final String METIN = """
      {"a": [1, 2]} // not a comment
      """;
  Map<String, List<Map<Integer, String>>> m = new HashMap<>();
  public <R> List<R> f(List<T> in, java.util.function.Function<T, R> g) throws java.io.IOException, InterruptedException {
    List<R> out = new ArrayList<>();
    dis: for (T t : in) {
      for (R r : out) { if (r == null) continue dis; }
      Runnable run = new Runnable() { @Override public void run() { System.out.println('}'); } };
      out.add(g.apply(t));
    }
    do { out.remove(0); } while (out.size() > 10);
    return out;
  }
}`;
const r = core.analyze(big);
assert.equal(r.P.classes, 3); // Big, P, Renk; anonymous classes are not counted
assert.ok(r.P.functions >= 3);
assert.deepEqual(r.findings.map(x => [x.kind, x.where, x.certain]), [['java_remove0', 'Big.f', true]]);

// Errors are reported in Turkish with a line number.
const err = src => JSON.parse(core.dispatch(JSON.stringify({op: 'analyze', src}))).__error__;
assert.ok(err('class A {\n  void f() {\n').message.startsWith('Satır 2:'));
assert.ok(err('class A { String s = "abc; }').message.includes('Metin kapatılmamış'));
assert.ok(err('').message.includes('boş'));
assert.ok(err('def f(a):\n    return a\n').message.includes('Java gibi görünmüyor'));
// Protocol: meta, and running ops are refused with an explanation.
const meta = JSON.parse(core.dispatch('{"op":"meta"}'));
assert.equal(meta.language, 'Java'); assert.equal(meta.mode, 'static');
assert.ok(err === err && JSON.parse(core.dispatch('{"op":"bench"}')).__error__.message.includes('statik'));
const out = JSON.parse(core.dispatch(JSON.stringify({op: 'analyze', src: EXAMPLES_JAVA['Ortak elemanlar'].src})));
assert.equal(out.mode, 'static'); assert.equal(out.lang, 'java');
assert.ok(out.findings.every(x => x.static && !x.safe && x.examples.length && x.lang === 'java'));

// Speed: a large file stays fast.
const t0 = Date.now();
core.analyze(wrap(Array.from({length: 400}, (_, i) => `void m${i}(List<Integer> a, int[] b) { for (int x : b) if (a.contains(x)) {} }`).join('\n')));
assert.ok(Date.now() - t0 < 3000, 'too slow: ' + (Date.now() - t0) + ' ms');
console.log('Java core tests passed.');
