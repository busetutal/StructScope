// StructScope JavaScript core. Speaks the same JSON protocol as python/core.py:
// dispatch('{"op":"analyze","src":"..."}') -> JSON text. This first version is static only:
// the code is parsed with Acorn and never executed.
/* global acorn */
var StructScopeJS = (function () {
  'use strict';
  const VERSION = '2.5.0';
  const parser = typeof acorn !== 'undefined' ? acorn : (typeof require === 'function' ? require('acorn') : null);

  const LOOPS = new Set(['ForStatement', 'ForOfStatement', 'ForInStatement', 'WhileStatement', 'DoWhileStatement']);
  const ITER_METHODS = new Set(['forEach', 'map', 'filter', 'reduce', 'reduceRight', 'some', 'every', 'find', 'findIndex', 'flatMap', 'sort']);
  const FUNCS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
  const MUTATORS = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin', 'add', 'delete', 'clear', 'set']);

  class UserError extends Error {
    constructor(message, line, text, hint) { super(message); this.line = line || null; this.text = text || null; this.hint = hint || null; }
  }

  const SYNTAX_TR = [
    [/Unterminated string constant/, 'Metin kapatılmamış: tırnak işaretinin eşi eksik.'],
    [/Unterminated template/, 'Şablon metin (`...`) kapatılmamış.'],
    [/Unterminated comment/, 'Yorum (/* ... */) kapatılmamış.'],
    [/Unterminated regular expression/, 'Düzenli ifade kapatılmamış.'],
    [/Unexpected token/, 'Beklenmeyen simge: parantez, virgül veya noktalı virgül eksik ya da fazla olabilir.'],
    [/Unexpected character/, 'JavaScript kodunda kullanılamayan bir karakter var.'],
    [/Identifier '.*' has already been declared/, 'Aynı isim aynı kapsamda iki kez tanımlanmış.'],
    [/Assigning to rvalue/, 'Atama yapılamayan bir ifadeye değer atanıyor.'],
    [/'return' outside of function/, 'return fonksiyonun dışında kullanılmış.'],
    [/Unexpected keyword/, 'Anahtar kelime beklenmeyen bir yerde kullanılmış.'],
  ];

  function parse(src) {
    const opts = {ecmaVersion: 'latest', locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, allowHashBang: true};
    try { return parser.parse(src, {...opts, sourceType: 'module'}); }
    catch (e1) {
      try { return parser.parse(src, {...opts, sourceType: 'script'}); }
      catch (e) {
        const lines = src.split('\n');
        const line = e.loc ? e.loc.line : null;
        const raw = String(e.message || '').replace(/\s*\(\d+:\d+\)$/, '');
        const tr = (SYNTAX_TR.find(([re]) => re.test(raw)) || [null, 'JavaScript söz dizimi hatası.'])[1];
        let hint = null;
        if (/:\s*(string|number|boolean|any|void)\b|\binterface\s+\w+|<\w+>\(/.test(src)) hint = 'Kod TypeScript tip yazımı içeriyor olabilir. TypeScript desteği planlanıyor; şimdilik tipleri çıkarıp düz JavaScript olarak dene.';
        else if (line && line >= lines.length - 1 && /Unexpected token|Unterminated/.test(raw)) hint = 'Hata son satırda. Kod yarıda kesilmiş olabilir; tamamını yapıştırdığından emin ol.';
        throw new UserError(line ? `Satır ${line}: ${tr}` : tr, line, line ? lines[line - 1] : null, hint);
      }
    }
  }

  // Walks the tree, calling visit(node, parents) for every node; parents[0] is the direct parent.
  function walk(node, visit, parents = []) {
    if (!node || typeof node.type !== 'string') return;
    visit(node, parents);
    const next = [node, ...parents];
    for (const key in node) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach(c => c && typeof c.type === 'string' && walk(c, visit, next));
      else if (v && typeof v.type === 'string') walk(v, visit, next);
    }
  }
  function nodes(root) { const out = []; walk(root, (n, p) => out.push([n, p])); return out; }

  // `a`, `this.items`, `obj.list` → comparable text; anything else → null.
  function key(n) {
    if (!n) return null;
    if (n.type === 'Identifier') return n.name;
    if (n.type === 'ThisExpression') return 'this';
    if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier') { const o = key(n.object); return o ? o + '.' + n.property.name : null; }
    return null;
  }
  const isCall = (n, method) => n && n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed
    && n.callee.property.type === 'Identifier' && (method === undefined || n.callee.property.name === method);
  const methodOf = n => (isCall(n) ? n.callee.property.name : null);

  // The loop that encloses a node inside the same function: a loop statement or an array iteration callback.
  function enclosingLoop(parents) {
    for (let i = 0; i < parents.length; i++) {
      const p = parents[i];
      if (LOOPS.has(p.type)) {
        // The initializer and iterable of a for/for-of run once, not on every iteration.
        const child = i ? parents[i - 1] : null;
        if (child && (child === p.init || child === p.right)) continue;
        return p;
      }
      if (FUNCS.has(p.type)) {
        const call = parents[i + 1];
        if (call && call.type === 'CallExpression' && call.arguments.includes(p) && ITER_METHODS.has(methodOf(call))) return call;
        return null;
      }
    }
    return null;
  }
  const scopeOf = parents => parents.find(p => FUNCS.has(p.type)) || null;
  function scopeName(scope, parents) {
    if (!scope) return '<modül>';
    if (scope.id) return scope.id.name;
    const i = parents.indexOf(scope), p = parents[i + 1];
    if (p && p.type === 'VariableDeclarator' && p.id.type === 'Identifier') return p.id.name;
    if (p && (p.type === 'MethodDefinition' || p.type === 'Property') && p.key) return p.key.name || p.key.value || '<metot>';
    if (p && p.type === 'CallExpression' && ITER_METHODS.has(methodOf(p))) return scopeName(scopeOf(parents.slice(i + 1)), parents.slice(i + 1));
    return '<anonim>';
  }
  // Loop variables and the iterated collection of a loop.
  function loopInfo(loop) {
    const bound = new Set(); let iter = null;
    const addPattern = pt => { if (!pt) return; if (pt.type === 'Identifier') bound.add(pt.name); else if (pt.type === 'VariableDeclaration') pt.declarations.forEach(d => addPattern(d.id));
      else if (pt.type === 'ArrayPattern') pt.elements.forEach(addPattern); else if (pt.type === 'ObjectPattern') pt.properties.forEach(p => addPattern(p.value || p.argument)); };
    if (loop.type === 'ForOfStatement' || loop.type === 'ForInStatement') { addPattern(loop.left); iter = key(loop.right); }
    else if (loop.type === 'ForStatement') {
      addPattern(loop.init);
      const t = loop.test; // i < a.length
      if (t && t.type === 'BinaryExpression' && /^<=?$/.test(t.operator) && t.right.type === 'MemberExpression' && !t.right.computed && t.right.property.name === 'length') iter = key(t.right.object);
    } else if (loop.type === 'CallExpression') {
      iter = key(loop.callee.object);
      const cb = loop.arguments[0];
      if (cb && FUNCS.has(cb.type)) cb.params.forEach(addPattern);
    }
    return {bound, iter};
  }
  function loopBody(loop) { return loop.type === 'CallExpression' ? loop.arguments[0] : loop.body; }

  // Is `k` changed anywhere inside root (assignment or a mutating method)?
  function mutatedIn(root, k, extra = []) {
    let hit = false;
    const check = (n, p) => {
      if (hit) return;
      if (n.type === 'AssignmentExpression' && key(n.left) === k) hit = true;
      else if (n.type === 'UpdateExpression' && key(n.argument) === k) hit = true;
      else if (n.type === 'CallExpression' && isCall(n) && key(n.callee.object) === k && MUTATORS.has(n.callee.property.name) && n !== extra[0]) hit = true;
      else if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && n.left.computed && key(n.left.object) === k) hit = true;
    };
    walk(root, check);
    return hit;
  }

  // Names assigned a Set/Map/object or a string somewhere: `.includes` on them is fine or not about arrays.
  function knownTypes(ast) {
    const fast = new Set(), strings = new Set();
    walk(ast, n => {
      let target = null, value = null;
      if (n.type === 'VariableDeclarator') { target = key(n.id); value = n.init; }
      else if (n.type === 'AssignmentExpression' && n.operator === '=') { target = key(n.left); value = n.right; }
      else if (n.type === 'PropertyDefinition') { target = 'this.' + (n.key && n.key.name); value = n.value; }
      if (!target || !value) return;
      if (value.type === 'NewExpression' && value.callee.type === 'Identifier' && /^(Set|Map|WeakSet|WeakMap)$/.test(value.callee.name)) fast.add(target);
      if ((value.type === 'Literal' && typeof value.value === 'string') || value.type === 'TemplateLiteral') strings.add(target);
    });
    return {fast, strings};
  }

  function analyze(src) {
    if (!src.trim()) throw new UserError('Kod alanı boş. Bir fonksiyon yapıştır veya hazır örneklerden birini seç.');
    const ast = parse(src);
    const lines = src.split('\n');
    const lineOf = n => n.loc.start.line;
    const text = n => (lines[lineOf(n) - 1] || '').trim();
    const {fast, strings} = knownTypes(ast);
    const found = new Map();
    let functions = 0, classes = 0;

    function add(kind, name, node, parents, before, after, extra = {}) {
      const scope = scopeOf(parents), where = scopeName(scope, parents);
      const k = [kind, name, where, extra.groupLine || ''].join('|');
      let f = found.get(k);
      if (!f) found.set(k, f = {kind, name, where, lineNos: [], safe: false, static: true, inLoop: true, sourceParam: null, examples: [], lang: 'javascript',
        reason: kind === 'nestedpair' || kind === 'sortinloop' || kind === 'aggloop' ? 'Algoritma önerisi: otomatik uygulanmaz ve doğrulanmaz.' : 'Statik öneri: JavaScript kodu çalıştırılmadı, davranış ve hız ölçülmedi.', ...extra});
      for (const l of [lineOf(node), ...(extra.lines || [])]) if (!f.lineNos.includes(l)) f.lineNos.push(l);
      if (f.examples.length < 3 && !f.examples.some(e => e.line === lineOf(node))) f.examples.push({line: lineOf(node), before, after});
      delete f.lines; delete f.groupLine;
    }

    for (const [n, parents] of nodes(ast)) {
      if (FUNCS.has(n.type)) functions++;
      if (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') classes++;
      const loop = enclosingLoop(parents);
      const info = loop ? loopInfo(loop) : null;
      const body = loop ? loopBody(loop) : null;

      if (loop && n.type === 'CallExpression' && isCall(n)) {
        const m = n.callee.property.name, recv = key(n.callee.object), arg = n.arguments[0];
        const local = recv && info.bound.has(recv.split('.')[0]);
        // 1) Array membership inside a loop: includes / indexOf compared with -1
        const parent = parents[0];
        const indexCompare = m === 'indexOf' && parent && parent.type === 'BinaryExpression' && /^(!==|===|!=|==|>=|<|>)$/.test(parent.operator)
          && [parent.left, parent.right].some(x => (x.type === 'UnaryExpression' && x.operator === '-' && x.argument.value === 1) || (x.type === 'Literal' && x.value === 0));
        if ((m === 'includes' || indexCompare) && recv && !local && !fast.has(recv) && !strings.has(recv) && n.arguments.length === 1
            && !(arg.type === 'Literal' && typeof arg.value === 'string') && arg.type !== 'TemplateLiteral') {
          const set = recv.split('.').pop() + 'Kume';
          add('js_includes', recv, n, parents, text(n), `const ${set} = new Set(${recv});  // döngüden önce bir kez\n... ${set}.has(${src.slice(arg.start, arg.end)}) ...`);
        } else if (m === 'indexOf' && recv && !local && !fast.has(recv) && !strings.has(recv) && n.arguments.length === 1 && !(arg.type === 'Literal' && typeof arg.value === 'string')) {
          // 2) indexOf used as a position inside a loop
          const map = recv.split('.').pop() + 'Konum';
          add('js_indexof', recv, n, parents, text(n), `const ${map} = new Map();\n${recv}.forEach((v, i) => { if (!${map}.has(v)) ${map}.set(v, i); });  // bir kez\n... (${map}.get(${src.slice(arg.start, arg.end)}) ?? -1) ...`);
        }
        // 3) shift() inside a loop
        if (m === 'shift' && recv && n.arguments.length === 0) {
          add('js_shift', recv, n, parents, text(n), `let bas = 0;  // ${recv}.shift() yerine okuma konumu\nwhile (bas < ${recv}.length) {\n  const eleman = ${recv}[bas++];\n  ...\n}`);
        }
        // 4) unshift() inside a loop
        if (m === 'unshift' && recv && n.arguments.length === 1) {
          add('js_unshift', recv, n, parents, text(n), `${recv}.push(${src.slice(arg.start, arg.end)});  // döngüde sona ekle\n// döngüden sonra bir kez: ${recv}.reverse();`);
        }
        // 5) find / findIndex / filter lookups by key inside a loop
        if (/^(find|findIndex|filter|some)$/.test(m) && recv && !local && arg && FUNCS.has(arg.type) && arg.params.length >= 1 && arg.params[0].type === 'Identifier') {
          const p0 = arg.params[0].name;
          const cmp = [];
          walk(arg.body, x => { if (x.type === 'BinaryExpression' && /^={2,3}$/.test(x.operator)) cmp.push(x); });
          const byKey = cmp.find(c => [c.left, c.right].some(s => s.type === 'MemberExpression' && key(s.object) === p0) || [c.left, c.right].some(s => s.type === 'Identifier' && s.name === p0));
          const counted = m === 'filter' && parent && parent.type === 'MemberExpression' && parent.property.name === 'length';
          if (byKey) {
            const side = [byKey.left, byKey.right].find(s => (s.type === 'MemberExpression' && key(s.object) === p0) || (s.type === 'Identifier' && s.name === p0));
            const other = side === byKey.left ? byKey.right : byKey.left;
            const prop = side.type === 'MemberExpression' ? src.slice(side.start, side.end).slice(p0.length) : '';
            const look = src.slice(other.start, other.end);
            const map = recv.split('.').pop() + (counted ? 'Sayim' : 'Harita');
            const after = counted
              ? `const ${map} = new Map();\nfor (const ${p0} of ${recv}) ${map}.set(${p0}${prop}, (${map}.get(${p0}${prop}) || 0) + 1);  // bir kez\n... (${map}.get(${look}) || 0) ...`
              : m === 'filter'
                ? `const ${map} = new Map();\nfor (const ${p0} of ${recv}) {\n  const k = ${p0}${prop};\n  if (!${map}.has(k)) ${map}.set(k, []);\n  ${map}.get(k).push(${p0});\n}  // bir kez\n... (${map}.get(${look}) || []) ...`
                : `const ${map} = new Map(${recv}.map(${p0} => [${p0}${prop}, ${p0}]));  // bir kez\n... ${map}.get(${look}) ...`;
            add(counted ? 'js_count' : 'js_lookup', recv, n, parents, text(n), after, {method: m});
          }
        }
        // 6) sorting inside a loop
        const sortTarget = m === 'sort' ? (key(n.callee.object) || (n.callee.object.type === 'ArrayExpression' && n.callee.object.elements.length === 1 && n.callee.object.elements[0] && n.callee.object.elements[0].type === 'SpreadElement' ? key(n.callee.object.elements[0].argument) : null)
          || (isCall(n.callee.object, 'slice') ? key(n.callee.object.callee.object) : null)) : (m === 'toSorted' ? recv : null);
        if (sortTarget && !info.bound.has(sortTarget.split('.')[0]) && !mutatedIn(body, sortTarget, [n]) && loop.type !== 'CallExpression') {
          add('sortinloop', sortTarget, n, parents, text(n), `// Veri döngüde değişmiyorsa döngüden önce bir kez sırala:\nconst ${sortTarget.split('.').pop()}Sirali = [...${sortTarget}].sort((a, b) => a - b);`);
        }
        // 7) reduce over an unchanged array inside a loop (sum)
        if (m === 'reduce' && recv && !info.bound.has(recv.split('.')[0]) && recv !== info.iter && !mutatedIn(body, recv) && loop.type !== 'CallExpression') {
          add('aggloop', recv, n, parents, text(n), `const toplam = ${src.slice(n.start, n.end)};  // döngüden önce bir kez\n... toplam ...`, {func: 'reduce'});
        }
      }
      // 7b) Math.max(...a) / Math.min(...a) inside a loop
      if (loop && n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && key(n.callee) && /^Math\.(max|min)$/.test(key(n.callee))
          && n.arguments.length === 1 && n.arguments[0].type === 'SpreadElement') {
        const k = key(n.arguments[0].argument);
        if (k && !info.bound.has(k.split('.')[0]) && !mutatedIn(body, k)) {
          const fn = n.callee.property.name, v = fn === 'max' ? 'enBuyuk' : 'enKucuk';
          add('aggloop', k, n, parents, text(n), `const ${v} = Math.${fn}(...${k});  // döngüden önce bir kez\n... ${v} ...`, {func: fn});
        }
      }
      // 8) copying spread / concat inside a loop: a = [...a, x], o = {...o, k: v}, a = a.concat(x)
      if (loop && n.type === 'AssignmentExpression' && n.operator === '=') {
        const t = key(n.left), r = n.right;
        const spreadArr = r.type === 'ArrayExpression' && r.elements.some(e => e && e.type === 'SpreadElement' && key(e.argument) === t);
        const spreadObj = r.type === 'ObjectExpression' && r.properties.some(e => e.type === 'SpreadElement' && key(e.argument) === t);
        const concat = isCall(r, 'concat') && key(r.callee.object) === t;
        if (t && (spreadArr || spreadObj || concat)) {
          const after = spreadObj ? `${t}[anahtar] = deger;  // nesneyi her turda kopyalamak yerine yerinde güncelle` : `${t}.push(...);  // diziyi her turda kopyalamak yerine sona ekle`;
          add('js_spread', t, n, parents, text(n), after, {variant: spreadObj ? 'object' : 'array'});
        }
      }
      // 8b) reduce((acc, x) => [...acc, x]) / ({...acc, [k]: v})
      if (n.type === 'CallExpression' && isCall(n, 'reduce') && n.arguments[0] && FUNCS.has(n.arguments[0].type)) {
        const cb = n.arguments[0], acc = cb.params[0] && cb.params[0].type === 'Identifier' ? cb.params[0].name : null;
        const ret = cb.body.type === 'BlockStatement' ? null : cb.body;
        if (acc && ret && ((ret.type === 'ArrayExpression' && ret.elements.some(e => e && e.type === 'SpreadElement' && key(e.argument) === acc))
            || (ret.type === 'ObjectExpression' && ret.properties.some(e => e.type === 'SpreadElement' && key(e.argument) === acc)))) {
          const obj = ret.type === 'ObjectExpression';
          add('js_spread', acc, n, [n, ...parents], text(n), obj ? `(${acc}, ...) => { ${acc}[anahtar] = deger; return ${acc}; }  // kopyalamadan güncelle` : `(${acc}, ...) => { ${acc}.push(...); return ${acc}; }  // kopyalamadan ekle`, {variant: obj ? 'object' : 'array'});
        }
      }
      // 9) nested loops over the same array: pair search
      if (LOOPS.has(n.type) && n.type !== 'WhileStatement' && n.type !== 'DoWhileStatement') {
        const outer = enclosingLoop(parents);
        if (outer && outer.type !== 'CallExpression') {
          const a = loopInfo(outer).iter, b = loopInfo(n).iter;
          if (a && a === b) {
            const cmps = [];
            walk(n.body, x => { if (x.type === 'BinaryExpression' && /^={2,3}$/.test(x.operator)) cmps.push(x); });
            const sum = cmps.find(c => [c.left, c.right].some(s => s.type === 'BinaryExpression' && s.operator === '+'));
            let variant = cmps.length ? 'equal' : 'generic', after;
            if (sum) {
              variant = 'sum';
              const other = sum.left.type === 'BinaryExpression' && sum.left.operator === '+' ? sum.right : sum.left;
              const goal = other.type === 'BinaryExpression' ? 'hedef' : src.slice(other.start, other.end);
              after = `const gorulen = new Map();\n${a}.forEach((eleman, i) => {\n  if (gorulen.has(${goal} - eleman)) { /* çift bulundu: gorulen.get(${goal} - eleman), i */ }\n  if (!gorulen.has(eleman)) gorulen.set(eleman, i);\n});`;
            } else if (cmps.length) after = `const gorulen = new Set();\nfor (const eleman of ${a}) {\n  if (gorulen.has(eleman)) { /* tekrar bulundu */ }\n  gorulen.add(eleman);\n}`;
            else after = `// Her çifti denemek yerine:\n// - eşitlik/toplam aranıyorsa: Map veya Set ile tek geçiş\n// - sıra/uzaklık aranıyorsa: ${a} bir kez sıralanıp iki işaretçi`;
            add('nestedpair', a, outer, parents, `${text(outer)} / ${text(n)}`, after, {variant, lines: [lineOf(n)], groupLine: lineOf(outer)});
          }
        }
      }
    }
    const findings = [...found.values()].sort((x, y) => x.lineNos[0] - y.lineNos[0]).map((f, i) => ({...f, id: 'f' + i, lineNos: f.lineNos.sort((a, b) => a - b)}));
    return {mode: 'static', lang: 'javascript', normSrc: src, P: {functions, classes},
      modeReason: 'JavaScript kodu şimdilik çalıştırılmadan, statik olarak incelenir; hız ölçümü ve davranış testi sonraki adımda eklenecek', findings};
  }

  function dispatch(raw) {
    try {
      const m = JSON.parse(raw);
      if (m.op === 'analyze') return JSON.stringify(analyze(m.src));
      if (m.op === 'meta') return JSON.stringify({version: VERSION, language: 'JavaScript', runtime: 'Acorn ' + (parser && parser.version), mode: 'static'});
      return JSON.stringify({__error__: {message: 'JavaScript için bu işlem henüz desteklenmiyor: ' + m.op}});
    } catch (e) {
      if (e instanceof UserError) return JSON.stringify({__error__: {message: e.message, line: e.line, text: e.text, hint: e.hint}});
      return JSON.stringify({__error__: {message: 'Beklenmeyen bir hata oluştu: ' + (e && e.message || e)}});
    }
  }
  return {dispatch, analyze, VERSION};
})();
if (typeof module !== 'undefined') module.exports = StructScopeJS;
