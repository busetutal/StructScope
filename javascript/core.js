// StructScope JavaScript core. Speaks the same JSON protocol as python/core.py:
// dispatch('{"op":"analyze","src":"..."}') -> JSON text.
// analyze parses the code with Acorn (TypeScript through @sveltejs/acorn-typescript) and finds slow
// patterns. When the code is a single runnable function, safe patterns also get an alternative
// version (built from the same source by text edits, never applied to the user's code) that the
// verify and bench ops run and time inside the browser worker.
/* global acorn, StructScopeParsers */
var StructScopeJS = (function () {
  'use strict';
  const VERSION = '2.6.0';
  const bundle = typeof StructScopeParsers !== 'undefined' ? StructScopeParsers
    : (typeof require === 'function' ? (() => { try { return require('./vendor/parsers.js'); } catch (e) { return null; } })() : null);
  const parser = bundle ? bundle.acorn : (typeof acorn !== 'undefined' ? acorn : null);
  const tsParsers = {};
  function tsParser(jsx) {
    if (!bundle || !bundle.tsPlugin) return null;
    return tsParsers[jsx] || (tsParsers[jsx] = parser.Parser.extend(bundle.tsPlugin({jsx})));
  }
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

  const TS_FILE = /\.(ts|mts|cts|tsx)$/i, JSX_FILE = /\.(jsx|tsx)$/i;
  // dialect: 'auto' (JavaScript, then TypeScript/JSX as a fallback), 'ts', 'tsx'.
  // Returns {ast, dialect: 'js' | 'ts'}; only plain JavaScript can be run.
  function parse(src, dialect = 'auto') {
    const opts = {ecmaVersion: 'latest', locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, allowHashBang: true};
    const attempts = [];
    if (dialect === 'auto') {
      attempts.push(['js', () => parser.parse(src, {...opts, sourceType: 'module'})], ['js', () => parser.parse(src, {...opts, sourceType: 'script'})]);
      if (tsParser(false)) attempts.push(['ts', () => tsParser(false).parse(src, {...opts, sourceType: 'module'})], ['ts', () => tsParser(true).parse(src, {...opts, sourceType: 'module'})]);
    } else {
      const P = tsParser(dialect === 'tsx');
      if (!P) throw new UserError('TypeScript ayrıştırıcısı yüklenemedi.');
      attempts.push(['ts', () => P.parse(src, {...opts, sourceType: 'module'})]);
      if (dialect === 'ts') attempts.push(['ts', () => tsParser(true).parse(src, {...opts, sourceType: 'module'})]);
    }
    const errors = [];
    for (const [d, run] of attempts) {
      try { return {ast: run(), dialect: d}; } catch (err) { errors.push(err); }
    }
    // Plain JavaScript errors are the most useful ones to show (script mode, like before).
    const e = dialect === 'auto' ? errors[1] : errors[0];
    const lines = src.split('\n');
    const line = e.loc ? e.loc.line : null;
    const raw = String(e.message || '').replace(/\s*\(\d+:\d+\)$/, '');
    const tr = (SYNTAX_TR.find(([re]) => re.test(raw)) || [null, dialect === 'auto' ? 'JavaScript söz dizimi hatası.' : 'TypeScript söz dizimi hatası.'])[1];
    let hint = null;
    if (dialect === 'auto' && !tsParser(false) && /:\s*(string|number|boolean|any|void)\b|\binterface\s+\w+|<\w+>\(/.test(src)) hint = 'Kod TypeScript tip yazımı içeriyor olabilir. TypeScript ayrıştırıcısı yüklenemedi; tipleri çıkarıp düz JavaScript olarak dene.';
    else if (line && line >= lines.length - 1 && /Unexpected token|Unterminated/.test(raw)) hint = 'Hata son satırda. Kod yarıda kesilmiş olabilir; tamamını yapıştırdığından emin ol.';
    throw new UserError(line ? `Satır ${line}: ${tr}` : tr, line, line ? lines[line - 1] : null, hint);
  }
  const dialectOf = path => (!path ? 'auto' : /\.d\.[cm]?ts$/i.test(path) ? 'ts' : TS_FILE.test(path) ? (JSX_FILE.test(path) ? 'tsx' : 'ts') : 'auto');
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
  // strict: also counts writes to any property (a.length = 0, a.x = 1, a[i]++, delete a[k]).
  function mutatedIn(root, k, extra = [], strict = false) {
    let hit = false;
    const member = t => t && t.type === 'MemberExpression' && (strict || t.computed) && key(t.object) === k;
    const check = (n, p) => {
      if (hit) return;
      if (n.type === 'AssignmentExpression' && key(n.left) === k) hit = true;
      else if (n.type === 'UpdateExpression' && (key(n.argument) === k || member(n.argument))) hit = true;
      else if (n.type === 'CallExpression' && isCall(n) && key(n.callee.object) === k && MUTATORS.has(n.callee.property.name) && n !== extra[0]) hit = true;
      else if (n.type === 'AssignmentExpression' && member(n.left)) hit = true;
      else if (strict && n.type === 'UnaryExpression' && n.operator === 'delete' && member(n.argument)) hit = true;
    };
    walk(root, check);
    return hit;
  }

  // Names assigned a Set/Map/object or a string somewhere: `.includes` on them is fine or not about arrays.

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

  // ---------------------------------------------------------------------------
  // Alternatives. Each safe pattern becomes a list of text edits on the original source; the
  // edited copy is only run and timed, never written back. Values that must be built once are
  // cached lazily (`cache ??= new Set(a)`) in a variable declared at the top of the function that
  // encloses the loop, so they are rebuilt on every call of that function.
  // ---------------------------------------------------------------------------
  const IDENT = /^[A-Za-z_$][\w$]*$/;
  const BUILD = {
    firstIndex: '((a) => { const m = new Map(); for (let i = a.length - 1; i >= 0; i--) m.set(a[i], i); return m; })',
    byKey: '((a, k) => { const m = new Map(); for (let i = a.length - 1; i >= 0; i--) m.set(k(a[i]), a[i]); return m; })',
    indexByKey: '((a, k) => { const m = new Map(); for (let i = a.length - 1; i >= 0; i--) m.set(k(a[i]), i); return m; })',
    groupByKey: '((a, k) => { const m = new Map(); for (const x of a) { const v = k(x), g = m.get(v); if (g) g.push(x); else m.set(v, [x]); } return m; })',
    countByKey: '((a, k) => { const m = new Map(); for (const x of a) { const v = k(x); m.set(v, (m.get(v) || 0) + 1); } return m; })'
  };

  function patternNames(p, out = new Set()) {
    if (!p) return out;
    if (p.type === 'Identifier') out.add(p.name);
    else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
    else if (p.type === 'RestElement') patternNames(p.argument, out);
    else if (p.type === 'ArrayPattern') p.elements.forEach(e => patternNames(e, out));
    else if (p.type === 'ObjectPattern') p.properties.forEach(x => patternNames(x.type === 'RestElement' ? x.argument : x.value, out));
    else if (p.type === 'VariableDeclaration') p.declarations.forEach(d => patternNames(d.id, out));
    return out;
  }
  // The function that runs the loop (the loop may itself be an iteration callback).
  function outerFn(parents, loop) {
    const i = parents.indexOf(loop);
    if (i < 0) return null;
    for (let j = i + 1; j < parents.length; j++) if (FUNCS.has(parents[j].type)) return parents[j];
    return null;
  }
  // `name` keeps the same value inside fn: not written, not re-declared inside a loop or a nested function.
  function stableIn(fn, name) {
    if (!fn || !IDENT.test(name) || mutatedIn(fn.body, name, [], true)) return false;
    let ok = true;
    walk(fn.body, (n, parents) => {
      if (!ok) return;
      if (FUNCS.has(n.type) && (n.params.some(p => patternNames(p).has(name)) || (n.id && n.id.name === name))) ok = false;
      else if (n.type === 'CatchClause' && n.param && patternNames(n.param).has(name)) ok = false;
      else if (n.type === 'ClassDeclaration' && n.id && n.id.name === name) ok = false;
      else if (n.type === 'VariableDeclarator' && patternNames(n.id).has(name) && parents.some(p => LOOPS.has(p.type) || FUNCS.has(p.type))) ok = false;
    });
    return ok;
  }
  // Identifier references (not declarations or property names) of `name` inside root.
  function refsIn(root, name, rootParents = []) {
    const out = [];
    walk(root, (n, parents) => {
      if (n.type !== 'Identifier' || n.name !== name) return;
      const p = parents[0];
      if (p && p.type === 'MemberExpression' && p.property === n && !p.computed) return;
      if (p && (p.type === 'Property' || p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && p.key === n && !p.computed && p.value !== n) return;
      if (p && p.type === 'VariableDeclarator' && p.id === n) return;
      if (p && FUNCS.has(p.type) && p.params.includes(n)) return;
      out.push([n, parents]);
    }, rootParents);
    return out;
  }
  // Start/end of an expression including the parentheses around it.
  function outerRange(src, node) {
    let s = node.start, e = node.end;
    for (;;) {
      let a = s - 1, b = e;
      while (a >= 0 && /\s/.test(src[a])) a--;
      while (b < src.length && /\s/.test(src[b])) b++;
      if (src[a] === '(' && src[b] === ')') { s = a; e = b + 1; } else return [s, e];
    }
  }
  // Pure, simple expression: a name, a property chain or a literal.
  const simpleExpr = n => !!n && (key(n) !== null || n.type === 'Literal' || (n.type === 'TemplateLiteral' && !n.expressions.length));
  const mentions = (root, name) => { let hit = false; walk(root, n => { if (n.type === 'Identifier' && n.name === name) hit = true; }); return hit; };

  function makeTransformer(src) {
    let prefix = '__ss';
    while (src.includes(prefix)) prefix += '_';
    const vars = new Map();
    let serial = 0;
    function cacheVar(fn, tag) {
      let m = vars.get(fn);
      if (!m) vars.set(fn, m = new Map());
      if (!m.has(tag)) m.set(tag, prefix + (serial++));
      return {name: m.get(tag), decl: {fn, name: m.get(tag)}};
    }
    const slice = n => src.slice(n.start, n.end);
    // (cache ??= init) at node, cache declared in the function that runs the loop.
    function cached(loop, parents, recv, tag, init, use, node) {
      if (!recv || !IDENT.test(recv)) return null;
      const fn = outerFn(parents, loop);
      if (!fn || !stableIn(fn, recv)) return null;
      const c = cacheVar(fn, tag + ':' + recv);
      return {edits: [{start: node.start, end: node.end, text: use(`(${c.name} ??= ${init})`)}], decls: [c.decl]};
    }
    return {
      includes(loop, parents, n, recv, arg) {
        return cached(loop, parents, recv, 'set', `new Set(${recv})`, c => `${c}.has(${slice(arg)})`, n);
      },
      indexOf(loop, parents, n, recv, arg) {
        return cached(loop, parents, recv, 'pos', `${BUILD.firstIndex}(${recv})`, c => `(${c}.get(${slice(arg)}) ?? -1)`, n);
      },
      extreme(loop, parents, n, k) {
        return cached(loop, parents, k, 'agg-' + n.callee.property.name, `${slice(n.callee)}(...${k})`, c => c, n);
      },
      // find/findIndex/some/filter with `x => x.key === value`; counted: filter(...).length
      lookup(loop, parents, n, recv, method, counted) {
        const cb = n.arguments[0];
        if (n.arguments.length !== 1 || cb.type !== 'ArrowFunctionExpression' || cb.async || cb.params.length !== 1 || cb.params[0].type !== 'Identifier') return null;
        const body = cb.body;
        if (body.type !== 'BinaryExpression' || body.operator !== '===') return null;
        const p0 = cb.params[0].name;
        const own = s => s.type === 'Identifier' ? s.name === p0 : (s.type === 'MemberExpression' && !!key(s) && key(s).split('.')[0] === p0);
        const side = own(body.left) ? body.left : own(body.right) ? body.right : null;
        const other = side === body.left ? body.right : body.left;
        if (!side || !simpleExpr(other) || mentions(other, p0)) return null;
        const keyFn = `(${p0}) => ${slice(side)}`, look = slice(other);
        const kinds = {
          find: [BUILD.byKey + `(${recv}, ${keyFn})`, c => `${c}.get(${look})`],
          findIndex: [BUILD.indexByKey + `(${recv}, ${keyFn})`, c => `(${c}.get(${look}) ?? -1)`],
          some: [`new Set(${recv}.map(${keyFn}))`, c => `${c}.has(${look})`],
          filter: counted ? [BUILD.countByKey + `(${recv}, ${keyFn})`, c => `(${c}.get(${look}) ?? 0)`]
            : [BUILD.groupByKey + `(${recv}, ${keyFn})`, c => `(${c}.get(${look})?.slice() ?? [])`]
        };
        if (!kinds[method]) return null;
        const target = counted ? parents[0] : n;
        return cached(loop, parents, recv, method + (counted ? '-count' : '') + ':' + slice(side).slice(p0.length), kinds[method][0], kinds[method][1], target);
      },
      // q.shift() on a local queue that is only pushed to, shifted and measured: keep a read position.
      shift(loop, parents, n, q) {
        if (!IDENT.test(q)) return null;
        const fn = outerFn(parents, loop) || scopeOf(parents);
        if (!fn) return null;
        let decl = null, declParents = null, count = 0;
        walk(fn.body, (x, ps) => { if (x.type === 'VariableDeclarator' && patternNames(x.id).has(q)) { count++; decl = x; declParents = ps; } });
        if (count !== 1 || decl.id.type !== 'Identifier' || !decl.init || decl.init.type !== 'ArrayExpression') return null;
        const stmt = declParents[0];
        if (!stmt || stmt.type !== 'VariableDeclaration' || !declParents[1] || !['BlockStatement', 'Program'].includes(declParents[1].type)) return null;
        if (fn.params.some(p => patternNames(p).has(q))) return null;
        const c = cacheVar(fn, 'head:' + q).name;
        const edits = [{start: stmt.end, end: stmt.end, text: `${src[stmt.end - 1] === ';' ? ' ' : ';'}let ${c} = 0;`}];
        for (const [r, ps] of refsIn(fn.body, q, [fn])) {
          const m = ps[0], call = ps[1];
          if (!m || m.type !== 'MemberExpression' || m.object !== r || m.computed) return null;
          const prop = m.property.name;
          if (prop === 'length') {
            if ((call.type === 'AssignmentExpression' && call.left === m) || (call.type === 'UpdateExpression')) return null;
            edits.push({start: m.start, end: m.end, text: `(${q}.length - ${c})`});
          } else if (prop === 'shift' && call.type === 'CallExpression' && call.callee === m && !call.arguments.length) {
            edits.push({start: call.start, end: call.end, text: `(${c} < ${q}.length ? ${q}[${c}++] : undefined)`});
          } else if (prop === 'push' && call.type === 'CallExpression' && call.callee === m && ps[2] && ps[2].type === 'ExpressionStatement') {
            // push's return value (the new length) is not used, so it can stay as it is.
          } else return null;
        }
        return {edits, decls: []};
      },
      // t = [...t, x] / t = {...t, k: v} / t = t.concat(x) on a fresh local literal: grow it in place.
      spread(parents, n, t, variant) {
        if (!IDENT.test(t)) return null;
        const fn = scopeOf(parents);
        if (!fn) return null;
        let decl = null, count = 0;
        walk(fn.body, x => { if (x.type === 'VariableDeclarator' && patternNames(x.id).has(t)) { count++; decl = x; } });
        const literal = variant === 'object' ? 'ObjectExpression' : 'ArrayExpression';
        if (count !== 1 || decl.id.type !== 'Identifier' || !decl.init || decl.init.type !== literal || fn.params.some(p => patternNames(p).has(t))) return null;
        // The value must not be shared: only read, returned, iterated or grown by these assignments.
        for (const [r, ps] of refsIn(fn.body, t, [fn])) {
          const p = ps[0];
          const ok = (p.type === 'MemberExpression' && p.object === r && !(ps[1].type === 'AssignmentExpression' && ps[1].left === p) && !(ps[1].type === 'CallExpression' && ps[1].callee === p && MUTATORS.has(p.property.name)))
            || p.type === 'ReturnStatement' || (p.type === 'ForOfStatement' && p.right === r) || (p.type === 'ForInStatement' && p.right === r)
            || (p.type === 'AssignmentExpression' && p.left === r) || p.type === 'SpreadElement' || (p.type === 'BinaryExpression' && /^(===|!==|in|instanceof)$/.test(p.operator));
          if (!ok) return null;
          if (p.type === 'SpreadElement' && !(ps[1] && (ps[1].type === 'ArrayExpression' || ps[1].type === 'ObjectExpression') && ps[2] && ps[2].type === 'AssignmentExpression' && key(ps[2].left) === t)) return null;
          if (p.type === 'AssignmentExpression' && !(p.operator === '=' && growth(p.right, t))) return null;
        }
        const text = grow(n.right, t, src);
        return text ? {edits: [{start: n.start, end: n.end, text}], decls: []} : null;
      },
      // reduce((acc, x) => [...acc, x], []) / ({...acc, [k]: v}, {}): fresh accumulator, grow in place.
      reduceSpread(n) {
        const cb = n.arguments[0], init = n.arguments[1];
        if (!init || !(init.type === 'ArrayExpression' || init.type === 'ObjectExpression')) return null;
        const acc = cb.params[0].name;
        const text = grow(cb.body, acc, src);
        if (!text) return null;
        const [s, e] = outerRange(src, cb.body);
        return {edits: [{start: s, end: e, text: '(' + text + ')'}], decls: []};
      },
      finish(f) {
        // Declarations for the lazily built caches, at the top of each function (after directives).
        const edits = [], byFn = new Map();
        for (const tx of f) for (const d of tx.decls) { if (!byFn.has(d.fn)) byFn.set(d.fn, new Set()); byFn.get(d.fn).add(d.name); }
        for (const [fn, names] of byFn) {
          const list = [...names].join(', ');
          if (fn.body.type === 'BlockStatement') {
            const dirs = fn.body.body.filter((st, i) => st.directive && fn.body.body.slice(0, i).every(x => x.directive));
            const at = dirs.length ? dirs[dirs.length - 1].end : fn.body.start + 1;
            edits.push({start: at, end: at, text: `${dirs.length && src[at - 1] !== ';' ? ';' : ''} let ${list};`});
          } else {
            const [s, e] = outerRange(src, fn.body);
            edits.push({start: s, end: s, text: `{ let ${list}; return `}, {start: e, end: e, text: '; }'});
          }
        }
        for (const tx of f) edits.push(...tx.edits);
        const seen = new Set();
        const unique = edits.filter(x => { const k = x.start + ':' + x.end + ':' + x.text; if (seen.has(k)) return false; seen.add(k); return true; });
        // Apply from the end; at the same start, replacements go first so insertions land before them.
        unique.sort((a, b) => b.start - a.start || (b.end - b.start) - (a.end - a.start));
        for (let i = 1; i < unique.length; i++) if (unique[i].end > unique[i - 1].start && unique[i].start !== unique[i].end && unique[i - 1].start !== unique[i - 1].end) return null;
        let out = src;
        for (const x of unique) out = out.slice(0, x.start) + x.text + out.slice(x.end);
        return out;
      }
    };
  }
  // Is `expr` a growth of t: [...t, ...], {...t, ...} or t.concat(...)?
  function growth(expr, t) {
    if (!expr) return false;
    if (expr.type === 'ArrayExpression' || expr.type === 'ObjectExpression') {
      const items = expr.type === 'ArrayExpression' ? expr.elements : expr.properties;
      return items.length > 1 && items[0] && items[0].type === 'SpreadElement' && key(items[0].argument) === t
        && items.slice(1).every(x => x && !(x.type === 'SpreadElement' && mentions(x.argument, t)));
    }
    return isCall(expr, 'concat') && key(expr.callee.object) === t && expr.arguments.length > 0;
  }
  function grow(expr, t, src) {
    if (!growth(expr, t)) return null;
    const slice = (a, b) => src.slice(a.start, b.end);
    if (expr.type === 'ArrayExpression') return `(${t}.push(${slice(expr.elements[1], expr.elements[expr.elements.length - 1])}), ${t})`;
    if (expr.type === 'ObjectExpression') return `Object.assign(${t}, {${slice(expr.properties[1], expr.properties[expr.properties.length - 1])}})`;
    return `(${t}.push(...[].concat(${slice(expr.arguments[0], expr.arguments[expr.arguments.length - 1])})), ${t})`;
  }

  // ---------------------------------------------------------------------------
  // Running. Like the Python side, only a file whose top level is declarations can be run; its
  // first function (1-3 plain parameters) is called with generated inputs.
  // ---------------------------------------------------------------------------
  const HOST_APIS = new Set(['document', 'window', 'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'navigator', 'location',
    'alert', 'prompt', 'confirm', 'require', 'process', 'Buffer', 'setTimeout', 'setInterval', 'setImmediate', 'requestAnimationFrame', 'importScripts', 'postMessage',
    'Worker', 'self', 'globalThis', 'eval', 'Function', '__dirname', '__filename']);
  const ARRAY_PROPS = new Set(['length', 'includes', 'indexOf', 'lastIndexOf', 'find', 'findIndex', 'findLast', 'findLastIndex', 'filter', 'map', 'forEach', 'some', 'every',
    'reduce', 'reduceRight', 'push', 'pop', 'shift', 'unshift', 'slice', 'splice', 'sort', 'toSorted', 'reverse', 'concat', 'join', 'flat', 'flatMap', 'at', 'fill', 'keys', 'entries', 'values']);
  const STRING_PROPS = new Set(['toLowerCase', 'toUpperCase', 'trim', 'split', 'charAt', 'charCodeAt', 'startsWith', 'endsWith', 'padStart', 'padEnd', 'replace', 'replaceAll', 'substring', 'localeCompare', 'repeat']);
  const NUM = {t: 'num'};

  function pureInit(n) {
    if (FUNCS.has(n.type)) return true;
    let ok = true;
    walk(n, x => {
      if (FUNCS.has(x.type)) return;
      if (x.type === 'CallExpression' || x.type === 'AwaitExpression' || x.type === 'TaggedTemplateExpression' || x.type === 'ImportExpression'
        || x.type === 'AssignmentExpression' || x.type === 'UpdateExpression' || x.type === 'YieldExpression') ok = false;
      if (x.type === 'NewExpression' && !(x.callee.type === 'Identifier' && /^(Set|Map|WeakMap|WeakSet|Array|Date|RegExp)$/.test(x.callee.name))) ok = false;
    });
    return ok;
  }

  function runnable(ast, src) {
    const reasons = [], candidates = [];
    for (const st of ast.body) {
      let s = st;
      if (s.type === 'ExportNamedDeclaration' && !s.source) { if (!s.declaration) continue; s = s.declaration; }
      else if (s.type === 'ExportDefaultDeclaration' && s.declaration.type === 'FunctionDeclaration' && s.declaration.id) s = s.declaration;
      if (s.type === 'ExpressionStatement' && s.directive) continue;
      if (s.type === 'FunctionDeclaration') { candidates.push({name: s.id.name, fn: s}); continue; }
      if (s.type === 'ClassDeclaration' || s.type === 'EmptyStatement') continue;
      if (s.type === 'VariableDeclaration' && s.declarations.every(d => !d.init || pureInit(d.init))) {
        for (const d of s.declarations) if (d.init && FUNCS.has(d.init.type) && d.id.type === 'Identifier') candidates.push({name: d.id.name, fn: d.init});
        continue;
      }
      const r = s.type === 'ImportDeclaration' || st.type === 'ExportAllDeclaration' || (st.type === 'ExportNamedDeclaration' && st.source) ? 'başka modüllerden import yapılıyor'
        : 'dosyada doğrudan çalışan komutlar var (ör. fonksiyon çağrısı veya console.log)';
      if (!reasons.includes(r)) reasons.push(r);
    }
    const used = new Set();
    walk(ast, (n, parents) => {
      const p = parents[0];
      if (n.type === 'ImportExpression') used.add('import()');
      if (n.type !== 'Identifier' || !HOST_APIS.has(n.name)) return;
      if (p && ((p.type === 'MemberExpression' && p.property === n && !p.computed) || ((p.type === 'Property' || p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && p.key === n && !p.computed))) return;
      used.add(n.name);
    });
    if (used.size) reasons.push(`tarayıcıya veya Node'a özgü API kullanılıyor (${[...used].slice(0, 3).join(', ')})`);
    if (!candidates.length) reasons.push(ast.body.some(s => s.type === 'ClassDeclaration') ? 'kodda doğrudan çağrılabilecek bir fonksiyon yok, yalnızca sınıf metotları var' : 'kodda fonksiyon tanımı yok');
    if (reasons.length) return {reasons};
    const {name, fn} = candidates[0];
    if (fn.async || fn.generator) return {reasons: ['async ve generator fonksiyonlar şimdilik ölçülemiyor']};
    const simple = fn.params.every(p => p.type === 'Identifier' || (p.type === 'AssignmentPattern' && p.left.type === 'Identifier'));
    if (!simple) return {reasons: ['ilk fonksiyonun parametreleri düz isimler olmalı (yapı bozma ve ...rest desteklenmiyor)']};
    if (fn.params.length < 1 || fn.params.length > 3) return {reasons: ['ilk fonksiyon 1–3 parametre almalı']};
    const params = fn.params.map(p => (p.left || p).name);
    const parentsOfBody = [fn];
    const shapes = params.map(p => inferShape(refsIn(fn.body, p, parentsOfBody), 0));
    return {reasons: [], fname: name, params, shapes};
  }

  // Guesses the shape of a value from how the code uses it: array, dictionary object, record or number.
  function inferShape(occs, depth) {
    if (depth > 3 || !occs.length) return NUM;
    let arr = false, map = false, str = false, obj = false;
    const elems = [], vals = [], props = new Map();
    const counters = new Set();
    for (let [node, parents] of occs) {
      while (parents[0] && ((parents[0].type === 'LogicalExpression' && parents[0].left === node) || parents[0].type === 'ChainExpression' || (parents[0].type === 'ConditionalExpression' && parents[0].test !== node))) { node = parents[0]; parents = parents.slice(1); }
      const p = parents[0];
      if (!p) continue;
      if (p.type === 'MemberExpression' && p.object === node) {
        if (!p.computed && p.property.type === 'Identifier') {
          const name = p.property.name, call = parents[1];
          if (ARRAY_PROPS.has(name)) {
            arr = true;
            if (call && call.type === 'CallExpression' && call.callee === p) {
              const cb = call.arguments[0];
              if (cb && FUNCS.has(cb.type)) {
                const ps = /^reduce/.test(name) ? [cb.params[1]] : name === 'sort' || name === 'toSorted' ? cb.params.slice(0, 2) : [cb.params[0]];
                for (const q of ps) if (q && q.type === 'Identifier') elems.push(...refsIn(cb.body, q.name, [cb, call, ...parents.slice(1)]));
              } else if ((name === 'includes' || name === 'indexOf') && cb && cb.type === 'Literal' && typeof cb.value === 'string') elems.push([{type: 'Literal'}, [{type: 'BinaryExpression', left: {}, right: cb}]]);
            }
          } else if (STRING_PROPS.has(name)) str = true;
          else { obj = true; if (!props.has(name)) props.set(name, []); props.get(name).push([p, parents.slice(1)]); }
        } else {
          const idx = p.property;
          const isIndex = (idx.type === 'Literal' && typeof idx.value === 'number') || (idx.type === 'BinaryExpression' && /^[+-]$/.test(idx.operator))
            || (idx.type === 'Identifier' && parents.some(q => q.type === 'ForStatement' && q.init && patternNames(q.init).has(idx.name)));
          if (isIndex) { arr = true; elems.push([p, parents.slice(1)]); } else { map = true; vals.push([p, parents.slice(1)]); }
        }
      } else if (p.type === 'ForOfStatement' && p.right === node) {
        arr = true;
        for (const name of patternNames(p.left)) elems.push(...refsIn(p.body, name, [p, ...parents.slice(1)]));
      } else if (p.type === 'ForInStatement' && p.right === node) map = true;
      else if (p.type === 'BinaryExpression' && p.operator === 'in' && p.right === node) map = true;
      else if (p.type === 'SpreadElement') { if (parents[1] && parents[1].type === 'ObjectExpression') obj = true; else arr = true; }
      else if (p.type === 'NewExpression' && p.arguments[0] === node && /^(Set|Map)$/.test(p.callee.name)) arr = true;
      else if (p.type === 'CallExpression' && p.callee.type === 'MemberExpression' && key(p.callee) && /^Object\.(keys|values|entries)$/.test(key(p.callee))) map = true;
      else if (p.type === 'BinaryExpression' && [p.left, p.right].some(x => (x.type === 'Literal' && typeof x.value === 'string') || x.type === 'TemplateLiteral')) str = true;
      else if (p.type === 'TemplateLiteral') { /* used as text: any value works */ }
    }
    if (arr) return {t: 'arr', of: inferShape(elems, depth + 1), len: 3};
    if (map) return {t: 'map', of: inferShape(vals, depth + 1), len: 3};
    if (props.size) { const out = {}; for (const [k, v] of props) out[k] = inferShape(v, depth + 1); return {t: 'obj', props: out}; }
    if (obj) return {t: 'obj', props: {id: NUM}};
    return str ? {t: 'str'} : NUM;
  }

  // Shape of a sample value (the custom input). Scalars at the top level keep their value.
  function shapeOf(v, depth = 0) {
    if (Array.isArray(v)) return {t: 'arr', of: merge(v.slice(0, 20).map(x => shapeOf(x, depth + 1))), len: Math.max(1, Math.min(8, v.length))};
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      if (keys.length && keys.every(k => /^-?\d+$/.test(k))) return {t: 'map', of: merge(keys.slice(0, 20).map(k => shapeOf(v[k], depth + 1))), len: Math.max(1, Math.min(8, keys.length))};
      const props = {};
      for (const k of keys) props[k] = shapeOf(v[k], depth + 1);
      return {t: 'obj', props};
    }
    if (typeof v === 'string') return {t: 'str', value: v};
    if (typeof v === 'number') return {t: 'num', value: v, int: Number.isInteger(v)};
    if (typeof v === 'boolean') return {t: 'bool', value: v};
    return {t: 'null', value: null};
  }
  function merge(shapes) {
    const s = shapes.find(x => x.t !== 'null') || NUM;
    if (s.t === 'num' && shapes.some(x => x.t === 'num' && x.int === false)) return {...s, int: false};
    if (s.t !== 'obj') return s;
    const props = {};
    for (const x of shapes) if (x.t === 'obj') for (const [k, v] of Object.entries(x.props)) if (!props[k]) props[k] = v;
    return {t: 'obj', props};
  }

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function leaf(ctx, int) {
    const {r, n, scenario, p} = ctx;
    let v;
    if (scenario === 'repeated') v = Math.floor(r() * 5);
    else if (scenario === 'unique') v = ctx.next++;
    else if (scenario === 'absent') v = Math.floor(r() * n) + p * (n + 1);
    else v = Math.floor(r() * n * (ctx.inMap ? 1 : 2));  // inside a dictionary values usually point at its own keys (graphs)
    return int === false ? v + Math.round(r() * 100) / 100 : v;
  }
  function gen(s, ctx, size) {
    if (s.t === 'arr') return Array.from({length: size == null ? (s.len || 3) : size}, () => gen(s.of || NUM, ctx));
    if (s.t === 'map') { const o = {}, len = size == null ? (s.len || 3) : size, inner = {...ctx, inMap: true}; for (let i = 0; i < len; i++) o[i] = gen(s.of || NUM, inner); ctx.next = inner.next; return o; }
    if (s.t === 'obj') { const o = {}; for (const [k, v] of Object.entries(s.props)) o[k] = gen(v, ctx); return o; }
    if (s.t === 'str') return 's' + leaf(ctx, true);
    if (s.t === 'bool') return ctx.r() < 0.5;
    if (s.t === 'null') return null;
    return leaf(ctx, s.int);
  }
  // queries: 'many' (every collection has n items), 'one' (first one has 1 item) or an integer (its size).
  function makeArgs(shapes, n, seed, scenario = 'random', queries = 'many') {
    const r = rng(seed), k = shapes.length;
    return shapes.map((s, p) => {
      let size = n;
      if (k > 1 && p === 0) { if (queries === 'one') size = 1; else if (Number.isInteger(queries)) size = queries; }
      const ctx = {r, n: Math.max(1, n), scenario, p, next: 0};
      if (s.t === 'arr' || s.t === 'map') {
        const v = gen(s, ctx, size);
        if (s.t === 'arr' && (s.of || NUM).t === 'num') {
          if (scenario === 'sorted') v.sort((a, b) => a - b);
          else if (scenario === 'unique') for (let i = v.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [v[i], v[j]] = [v[j], v[i]]; }
        }
        return v;
      }
      if ('value' in s) return s.value;
      if (s.t === 'num') return Math.floor(r() * ctx.n);
      return gen(s, ctx);
    });
  }
  function testCases(shapes, custom, scenario, queries) {
    const sc = scenario === 'custom' ? 'random' : scenario, q = queries === 'custom' ? 'many' : queries;
    const cases = [['Kullanıcı girdisi', custom], ['Boş', makeArgs(shapes, 0, 1)], ['Tek eleman', makeArgs(shapes, 1, 2)],
      ['Tekrarlı', makeArgs(shapes, 4, 3, 'repeated')], ['Sıralı', makeArgs(shapes, 6, 4, 'sorted')]];
    for (let seed = 0; seed < 8; seed++) cases.push([`Üretilen #${seed + 1}`, makeArgs(shapes, 19 + seed * 3, seed + 10, sc, q)]);
    return cases;
  }

  // ---- loading and observing ----
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const clone = v => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  function stripExports(src) {
    const {ast} = parse(src);
    const cuts = [];
    for (const s of ast.body) {
      if (s.type === 'ExportNamedDeclaration' && !s.source) cuts.push(s.declaration ? [s.start, s.declaration.start] : [s.start, s.end]);
      else if (s.type === 'ExportDefaultDeclaration') cuts.push([s.start, s.declaration.start]);
    }
    let out = src;
    for (const [a, b] of cuts.reverse()) out = out.slice(0, a) + ' '.repeat(b - a) + out.slice(b);
    return out;
  }
  function makeConsole(out) {
    let size = 0;
    const write = (...a) => {
      const line = a.map(x => (typeof x === 'string' ? x : short(x, 400))).join(' ') + '\n';
      size += line.length;
      if (size > 20000) throw new RangeError('Yazdırılan çıktı 20.000 karakter sınırını aştı.');
      out.push(line);
    };
    return {log: write, info: write, warn: write, error: write, debug: write, table: write, dir: write, time() {}, timeEnd() {}, count() {}, assert() {}, trace() {}, group() {}, groupEnd() {}};
  }
  const QUIET = {log() {}, info() {}, warn() {}, error() {}, debug() {}, table() {}, dir() {}, time() {}, timeEnd() {}, count() {}, assert() {}, trace() {}, group() {}, groupEnd() {}};
  function load(src, fname, con) {
    const code = stripExports(src) + `\n;return ${fname};`;
    const fn = new Function('console', code)(con);
    if (typeof fn !== 'function') throw new UserError(`${fname} bir fonksiyon değil.`);
    return fn;
  }
  // Math.random is seeded during a verification run, so both versions see the same numbers.
  function seeded(seed, body) {
    const original = Math.random;
    Math.random = rng(seed);
    try { return body(); } finally { Math.random = original; }
  }
  function observe(src, fname, args) {
    const argv = clone(args), out = [];
    return seeded(20261212, () => {
      const fn = load(src, fname, makeConsole(out));
      let value, error = null;
      try { value = fn(...argv); } catch (e) { error = [(e && e.name) || 'Error', String((e && e.message) || e)]; }
      return {value, args: argv, stdout: out.join(''), error};
    });
  }
  function same(a, b, seen = new Map()) {
    if (a === b || (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b))) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return typeof a === 'function' && typeof b === 'function';
    if (seen.get(a) === b) return true;
    seen.set(a, b);
    if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b) && (a.constructor && a.constructor.name) !== (b.constructor && b.constructor.name)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i], seen));
    if (a instanceof Map) { if (a.size !== b.size) return false; const B = [...b]; return [...a].every(([k, v], i) => same(k, B[i][0], seen) && same(v, B[i][1], seen)); }
    if (a instanceof Set) { if (a.size !== b.size) return false; const B = [...b]; return [...a].every((x, i) => (typeof x !== 'object' || x === null ? b.has(x) : same(x, B[i], seen))); }
    if (a instanceof Date) return a.getTime() === b.getTime();
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k], seen));
  }
  function short(x, limit = 1800) {
    const seen = new WeakSet();
    const show = v => {
      if (v === undefined) return 'undefined';
      if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
      if (typeof v === 'bigint') return v + 'n';
      if (typeof v === 'string') return JSON.stringify(v);
      if (typeof v === 'function') return '[Function]';
      if (v === null || typeof v !== 'object') return String(v);
      if (seen.has(v)) return '[Döngüsel]';
      seen.add(v);
      if (Array.isArray(v)) return '[' + v.map(show).join(', ') + ']';
      if (v instanceof Map) return 'Map {' + [...v].map(([k, w]) => show(k) + ' => ' + show(w)).join(', ') + '}';
      if (v instanceof Set) return 'Set {' + [...v].map(show).join(', ') + '}';
      return '{' + Object.keys(v).map(k => (IDENT.test(k) ? k : JSON.stringify(k)) + ': ' + show(v[k])).join(', ') + '}';
    };
    const s = show(x);
    return s.length > limit ? s.slice(0, limit) + '…' : s;
  }
  function verify(src, alt, fname, cases) {
    let matches = 0, valid = 0;
    for (const [label, args] of cases) {
      const a = observe(src, fname, args), b = observe(alt, fname, args);
      const field = ['error', 'value', 'args', 'stdout'].find(k => !same(a[k], b[k]));
      if (field) return {status: 'diff', tested: matches + 1, case: label, field, input: short(args), original: short(a[field]), alternative: short(b[field])};
      matches++;
      if (!a.error) valid++;
    }
    return {status: valid ? 'same' : 'inconclusive', tested: matches, valid,
      note: 'Dönüş değeri, girdinin çağrı sonrası durumu, hata ve console çıktısı karşılaştırıldı. Test başarısı genel doğruluk kanıtı değildir.'};
  }

  // ---- timing ----
  const TARGET_SAMPLE = 0.005, MAX_INNER = 200, MAX_COPY_ITEMS = 2000000;
  const sizeOf = args => args.reduce((s, a) => s + (Array.isArray(a) ? a.length : a && typeof a === 'object' ? Object.keys(a).length : 1), 0);
  const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  function measure(fn, args, repeats, cap, target = TARGET_SAMPLE, maxInner = MAX_INNER) {
    const call = inner => {
      // Fresh copies are made before the timer starts; copying is not measured.
      const copies = [];
      for (let i = 0; i < inner; i++) copies.push(clone(args));
      const start = now();
      for (const a of copies) fn(...a);
      return (now() - start) / 1000 / inner;
    };
    // The first calls run before the JIT compiler has optimised the function: warm up first.
    let warm = call(1);
    if (warm > cap) return {t: warm, best: warm, maximum: warm, spread: 0, samples: [warm], over: true, inner: 1};
    for (let i = 0; i < 2 && warm < cap / 4; i++) warm = Math.min(warm, call(1));
    let inner = 1;
    if (warm < target) inner = Math.min(maxInner, Math.max(1, Math.floor(target / Math.max(warm, 1e-7)) + 1), Math.max(1, Math.floor(MAX_COPY_ITEMS / Math.max(1, sizeOf(args)))));
    call(inner);
    const samples = [];
    for (let i = 0; i < repeats; i++) samples.push(call(inner));
    const t = median(samples), best = Math.min(...samples), maximum = Math.max(...samples);
    return {t, best, maximum, spread: (maximum - best) / Math.max(t, 1e-12), samples, over: false, inner};
  }
  function bench(src, fname, args, repeats = 5, cap = 0.5, target = null) {
    const fn = load(src, fname, QUIET);
    // target: longer samples for tiny inputs (crossover finder), so a coarse timer does not tie them.
    return target ? measure(fn, args, repeats, cap, Math.min(Number(target), 0.05), 20000) : measure(fn, args, repeats, cap);
  }

  function validateCustom(raw, k) {
    const a = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(a) || a.length !== k) throw new UserError(`Test girdisinin dış listesi ${k} parametre değeri içermeli.`);
    if (JSON.stringify(a).length > 30000) throw new UserError('Özel test girdisi en fazla 30.000 karakter olabilir.');
    return a;
  }
  function analyze(src, opts = {}) {
    if (!src.trim()) throw new UserError('Kod alanı boş. Bir fonksiyon yapıştır veya hazır örneklerden birini seç.');
    const {ast, dialect} = parse(src, opts.dialect || 'auto');
    const T = makeTransformer(src);
    const lines = src.split('\n');
    const lineOf = n => n.loc.start.line;
    const text = n => (lines[lineOf(n) - 1] || '').trim();
    const {fast, strings} = knownTypes(ast);
    const found = new Map();
    let functions = 0, classes = 0;

    function add(kind, name, node, parents, before, after, extra = {}, tx = null) {
      const scope = scopeOf(parents), where = scopeName(scope, parents);
      const k = [kind, name, where, extra.groupLine || ''].join('|');
      let f = found.get(k);
      if (!f) found.set(k, f = {kind, name, where, lineNos: [], safe: false, static: true, inLoop: true, sourceParam: null, examples: [], lang: 'javascript',
        reason: kind === 'nestedpair' || kind === 'sortinloop' || kind === 'aggloop' ? 'Algoritma önerisi: otomatik uygulanmaz ve doğrulanmaz.' : 'Statik öneri: JavaScript kodu çalıştırılmadı, davranış ve hız ölçülmedi.', ...extra, _tx: [], _ok: true});
      if (tx) f._tx.push(tx); else f._ok = false;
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
          add('js_includes', recv, n, parents, text(n), `const ${set} = new Set(${recv});  // döngüden önce bir kez\n... ${set}.has(${src.slice(arg.start, arg.end)}) ...`, {},
            m === 'includes' ? T.includes(loop, parents, n, recv, arg) : T.indexOf(loop, parents, n, recv, arg));
        } else if (m === 'indexOf' && recv && !local && !fast.has(recv) && !strings.has(recv) && n.arguments.length === 1 && !(arg.type === 'Literal' && typeof arg.value === 'string')) {
          // 2) indexOf used as a position inside a loop
          const map = recv.split('.').pop() + 'Konum';
          add('js_indexof', recv, n, parents, text(n), `const ${map} = new Map();\n${recv}.forEach((v, i) => { if (!${map}.has(v)) ${map}.set(v, i); });  // bir kez\n... (${map}.get(${src.slice(arg.start, arg.end)}) ?? -1) ...`, {}, T.indexOf(loop, parents, n, recv, arg));
        }
        // 3) shift() inside a loop
        if (m === 'shift' && recv && n.arguments.length === 0) {
          add('js_shift', recv, n, parents, text(n), `let bas = 0;  // ${recv}.shift() yerine okuma konumu\nwhile (bas < ${recv}.length) {\n  const eleman = ${recv}[bas++];\n  ...\n}`, {}, T.shift(loop, parents, n, recv));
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
            add(counted ? 'js_count' : 'js_lookup', recv, n, parents, text(n), after, {method: m}, T.lookup(loop, parents, n, recv, m, counted));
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
          add('aggloop', k, n, parents, text(n), `const ${v} = Math.${fn}(...${k});  // döngüden önce bir kez\n... ${v} ...`, {func: fn}, T.extreme(loop, parents, n, k));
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
          add('js_spread', t, n, parents, text(n), after, {variant: spreadObj ? 'object' : 'array'}, T.spread(parents, n, t, spreadObj ? 'object' : 'array'));
        }
      }
      // 8b) reduce((acc, x) => [...acc, x]) / ({...acc, [k]: v})
      if (n.type === 'CallExpression' && isCall(n, 'reduce') && n.arguments[0] && FUNCS.has(n.arguments[0].type)) {
        const cb = n.arguments[0], acc = cb.params[0] && cb.params[0].type === 'Identifier' ? cb.params[0].name : null;
        const ret = cb.body.type === 'BlockStatement' ? null : cb.body;
        if (acc && ret && ((ret.type === 'ArrayExpression' && ret.elements.some(e => e && e.type === 'SpreadElement' && key(e.argument) === acc))
            || (ret.type === 'ObjectExpression' && ret.properties.some(e => e.type === 'SpreadElement' && key(e.argument) === acc)))) {
          const obj = ret.type === 'ObjectExpression';
          add('js_spread', acc, n, [n, ...parents], text(n), obj ? `(${acc}, ...) => { ${acc}[anahtar] = deger; return ${acc}; }  // kopyalamadan güncelle` : `(${acc}, ...) => { ${acc}.push(...); return ${acc}; }  // kopyalamadan ekle`, {variant: obj ? 'object' : 'array'}, T.reduceSpread(n));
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
    const P = {functions, classes, fname: null, params: [], lines};
    const plan = dialect === 'js' && !opts.static ? runnable(ast, src) : {reasons: [dialect === 'ts' ? 'TypeScript kodu şimdilik çalıştırılmadan incelenir' : 'yalnızca statik tarama istendi']};
    if (plan.reasons.length) {
      findings.forEach(f => { delete f._tx; delete f._ok; });
      const why = dialect === 'ts' && plan.reasons.length === 1 ? plan.reasons[0] + '; tipler kaldırılıp düz JavaScript olarak yapıştırılırsa ölçülebilir.'
        : 'Bu kod tek bir fonksiyon olarak çalıştırılamıyor: ' + plan.reasons.join('; ') + '. Bu yüzden statik analiz yapıldı.';
      return {mode: 'static', lang: 'javascript', dialect, normSrc: src, P, modeReason: why, findings};
    }
    for (const f of findings) {
      const alt = f._ok && f._tx.length ? T.finish(f._tx) : null;
      let valid = false;
      if (alt) { try { parse(alt); valid = true; } catch (e) { valid = false; } }
      if (valid) Object.assign(f, {safe: true, static: false, altSrc: alt, reason: null});
      else if (!f.reason.startsWith('Algoritma')) f.reason = 'Bu kullanım otomatik dönüştürülemedi (ör. dizi başka yerde değişiyor veya paylaşılıyor); öneri ölçülmeden gösterilir.';
      delete f._tx; delete f._ok;
    }
    Object.assign(P, {fname: plan.fname, params: plan.params, sampleInput: makeArgs(plan.shapes, 5, 1)});
    return {mode: 'run', lang: 'javascript', dialect, normSrc: src, P, modeReason: null, findings};
  }

  function dispatch(raw) {
    try {
      const m = JSON.parse(raw);
      const out = run(m);
      return JSON.stringify(out === undefined ? null : out);
    } catch (e) {
      if (e instanceof UserError) return JSON.stringify({__error__: {message: e.message, line: e.line, text: e.text, hint: e.hint}});
      return JSON.stringify({__error__: {message: 'Beklenmeyen bir hata oluştu: ' + ((e && e.message) || e)}});
    }
  }
  function run(m) {
    if (m.op === 'analyze') return analyze(m.src, {dialect: m.dialect || dialectOf(m.path), static: !!m.static});
    if (m.op === 'meta') {
      const engine = typeof navigator !== 'undefined' && navigator.userAgent ? navigator.userAgent : (typeof process !== 'undefined' ? 'Node ' + process.version : 'bilinmiyor');
      return {version: VERSION, language: 'JavaScript', runtime: 'Acorn ' + (parser && parser.version), engine, mode: 'run', timer: 'performance.now', estimator: 'median', seedRule: 'n * 7 + 1', repeats: 5};
    }
    if (m.op === 'verify') {
      const custom = validateCustom(m.custom, m.k);
      return verify(m.src, m.alt, m.fname, testCases(custom.map(v => shapeOf(v)), custom, m.scenario, m.queries));
    }
    if (m.op === 'bench' || m.op === 'memory') {
      const custom = validateCustom(m.custom, m.k);
      let q = m.queries;
      if (Number.isInteger(m.nq)) q = Math.max(1, Math.min(m.nq, 100000));
      const seed = Number.isInteger(m.seed) ? m.seed : m.n * 7 + 1;
      // Explicit arguments come from the worst-case input hunter (plain number arrays).
      const args = Array.isArray(m.args) ? m.args : q === 'custom' ? custom : makeArgs(custom.map(v => shapeOf(v)), m.n, seed, m.scenario, q);
      // Browsers do not let a page measure the JavaScript heap of a worker; memory is not reported.
      if (m.op === 'memory') return {peak: null};
      try {
        const repeats = Math.max(1, Math.min(parseInt(m.repeats || 5, 10), 9));
        return bench(m.src, m.fname, args, repeats, Number(m.cap || 0.5), m.target);
      } catch (e) {
        return {err: ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e)};
      }
    }
    throw new UserError('JavaScript için bu işlem desteklenmiyor: ' + m.op);
  }
  return {dispatch, analyze, makeArgs, shapeOf, VERSION, dialectOf};
})();
if (typeof module !== 'undefined') module.exports = StructScopeJS;
