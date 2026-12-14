// StructScope JavaScript/TypeScript scanner for the command line and the VS Code extension.
// Static only: the code is parsed, never run and never changed.
//
//   require('./scan.js').scanSource(src, 'app.ts') -> {findings, error}
//   echo '[{"path":"a.js","src":"..."}]' | node javascript/scan.js   -> JSON on stdout
const core = require('./core.js');

// Short titles for reports outside the browser (the browser uses js/logic.js META).
const KINDS = {
  js_includes: ['Döngüde dizi araması', 'Set', 'O(n) → ortalama O(1) / arama'],
  js_indexof: ['Döngüde konum arama', 'Map (değer → konum)', 'O(n) → ortalama O(1) / arama'],
  js_shift: ['Dizinin başından çıkarma', 'okuma konumu / kuyruk', 'O(n) → O(1) / çıkarma'],
  js_unshift: ['Dizinin başına ekleme', 'push + reverse', 'O(n) → O(1) / ekleme'],
  js_lookup: ['Döngüde anahtarla arama', 'Map (anahtar → kayıt)', 'O(n × m) → O(n + m)'],
  js_count: ['Döngüde filtreleyip sayma', 'Map ile sayım', 'O(n × k) → O(n + k)'],
  js_spread: ['Döngüde kopyalayarak büyütme', 'push / yerinde güncelleme', 'O(n²) kopyalama → O(n)'],
  nestedpair: ['İç içe döngüde çift arama', 'Map / Set ile tek geçiş', 'O(n²) → ortalama O(n)'],
  sortinloop: ['Döngü içinde sıralama', 'döngü dışında bir kez sırala', 'O(k × n log n) → O(n log n)'],
  aggloop: ['Döngüde tekrar hesaplanan max/min/toplam', 'döngüden önce bir kez hesapla', 'O(n) / tur → bir kez O(n)']
};
const ALGORITHM = new Set(['nestedpair', 'sortinloop', 'aggloop']);
const UNCERTAIN = new Set(['js_includes', 'js_indexof']);
const EXTENSIONS = /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx)$/i;
const SKIPPED = /\.(min\.js|d\.[cm]?ts)$/i;

function scanSource(src, path = '<stdin>') {
  const r = JSON.parse(core.dispatch(JSON.stringify({op: 'analyze', src, path, static: true})));
  if (r.__error__) return {findings: [], error: {line: r.__error__.line || 1, message: r.__error__.message, hint: r.__error__.hint || null}};
  const findings = r.findings.map(f => {
    const [title, alternative, complexity] = KINDS[f.kind] || [f.kind, '', ''];
    const ex = (f.examples && f.examples[0]) || {};
    return {path, line: f.lineNos[0], lines: f.lineNos, kind: f.kind, name: f.name, where: f.where, title, alternative, complexity,
      algorithm: ALGORITHM.has(f.kind),
      // includes/indexOf also exist on strings; the receiver's type is unknown to a static scan.
      certain: !UNCERTAIN.has(f.kind), before: ex.before || '', after: ex.after || '', language: r.dialect === 'ts' ? 'typescript' : 'javascript'};
  });
  return {findings, error: null};
}

module.exports = {scanSource, KINDS, EXTENSIONS, SKIPPED, VERSION: core.VERSION};

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => { input += d; });
  process.stdin.on('end', () => {
    const files = JSON.parse(input || '[]');
    const out = files.map(({path, src}) => ({path, ...scanSource(src, path)}));
    process.stdout.write(JSON.stringify({version: core.VERSION, results: out}));
  });
}
