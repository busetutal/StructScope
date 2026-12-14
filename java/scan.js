// StructScope Java scanner for the command line and the VS Code extension.
// Static only: the code is tokenized and read, never compiled, run or changed.
//
//   require('./scan.js').scanSource(src, 'App.java') -> {findings, error}
const core = require('./core.js');

// Short titles for reports outside the browser (the browser uses js/logic.js META).
const KINDS = {
  java_contains: ['Döngüde liste araması', 'HashSet', 'O(n) → ortalama O(1) / arama'],
  java_indexof: ['Döngüde konum arama', 'HashMap (değer → konum)', 'O(n) → ortalama O(1) / arama'],
  java_remove0: ['ArrayList başından çıkarma', 'ArrayDeque', 'O(n) → O(1) / çıkarma'],
  java_add0: ['ArrayList başına ekleme', 'ArrayDeque.addFirst', 'O(n) → O(1) / ekleme'],
  java_linkedget: ['LinkedList üzerinde get(i)', 'iterator / ArrayList', 'O(n) → O(1) / erişim'],
  java_lookup: ['Döngüde anahtarla arama', 'HashMap (anahtar → kayıt)', 'O(n × m) → O(n + m)'],
  java_count: ['Döngüde tekrar tekrar sayma', 'HashMap ile sayım (merge)', 'O(n × k) → O(n + k)'],
  java_strconcat: ['Döngüde String birleştirme', 'StringBuilder', 'O(n²) kopyalama → O(n)'],
  java_removeall: ['removeAll/retainAll ile liste', 'HashSet argüman', 'O(n × m) → O(n + m)'],
  java_addsort: ['Ekle ve yeniden sırala', 'binarySearch ile yerine ekle / PriorityQueue', 'O(n log n) → O(n) / ekleme'],
  nestedpair: ['İç içe döngüde çift arama', 'HashMap / HashSet ile tek geçiş', 'O(n²) → ortalama O(n)'],
  sortinloop: ['Döngü içinde sıralama', 'döngü dışında bir kez sırala', 'O(k × n log n) → O(n log n)'],
  aggloop: ['Döngüde tekrar hesaplanan max/min/toplam', 'döngüden önce bir kez hesapla', 'O(n) / tur → bir kez O(n)']
};
const ALGORITHM = new Set(['nestedpair', 'sortinloop', 'aggloop']);
const EXTENSIONS = /\.java$/i;

function scanSource(src, path = '<stdin>') {
  const r = JSON.parse(core.dispatch(JSON.stringify({op: 'analyze', src})));
  if (r.__error__) return {findings: [], error: {line: r.__error__.line || 1, message: r.__error__.message, hint: r.__error__.hint || null}};
  const findings = r.findings.map(f => {
    const [title, alternative, complexity] = KINDS[f.kind] || [f.kind, '', ''];
    const ex = (f.examples && f.examples[0]) || {};
    return {path, line: f.lineNos[0], lines: f.lineNos, kind: f.kind, name: f.name, where: f.where, title, alternative, complexity,
      algorithm: ALGORITHM.has(f.kind), certain: f.certain !== false, note: f.typeNote || null,
      before: ex.before || '', after: ex.after || '', language: 'java'};
  });
  return {findings, error: null};
}

module.exports = {scanSource, KINDS, EXTENSIONS, VERSION: core.VERSION};
