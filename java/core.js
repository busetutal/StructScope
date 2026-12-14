// StructScope Java core. Speaks the same JSON protocol as python/core.py and javascript/core.js:
// dispatch('{"op":"analyze","src":"..."}') -> JSON text.
// Java cannot be compiled and run inside the browser here, so the analysis is static only: the code
// is tokenized and its structure (classes, methods, loops, lambdas, declarations) is read without a
// compiler. Because Java declares types (List<String> names = new ArrayList<>()), most findings know
// the receiver's collection type and are marked certain; the rest are marked possible.
// The tool only advises: the user's code is never changed.
var StructScopeJava = (function () {
  'use strict';
  const VERSION = '1.0.0';

  class UserError extends Error {
    constructor(message, line, text, hint) { super(message); this.line = line || null; this.text = text || null; this.hint = hint || null; }
  }

  const KEYWORDS = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if '
    + 'implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws '
    + 'transient try void volatile while true false null yield record sealed permits non').split(' '));
  const PRIMITIVES = new Set(['int', 'long', 'double', 'float', 'boolean', 'char', 'byte', 'short']);
  const CONTROL = new Set(['if', 'for', 'while', 'switch', 'catch', 'synchronized', 'try', 'do', 'else', 'return', 'new', 'throw', 'case', 'finally']);
  // Stream and collection methods whose lambda argument runs once per element.
  const ITER_METHODS = new Set(['forEach', 'forEachOrdered', 'map', 'filter', 'flatMap', 'anyMatch', 'allMatch', 'noneMatch', 'mapToInt', 'mapToLong', 'mapToDouble',
    'mapToObj', 'peek', 'removeIf', 'replaceAll', 'reduce', 'takeWhile', 'dropWhile', 'sorted', 'max', 'min', 'collect']);
  const MUTATORS = new Set(['add', 'addAll', 'addFirst', 'addLast', 'remove', 'removeAll', 'removeIf', 'retainAll', 'set', 'clear', 'sort', 'put', 'putAll', 'poll',
    'pollFirst', 'pollLast', 'push', 'pop', 'offer', 'offerFirst', 'offerLast', 'replaceAll', 'merge', 'compute', 'computeIfAbsent', 'removeFirst', 'removeLast']);
  const COLLECTIONS_MUTATORS = new Set(['sort', 'shuffle', 'reverse', 'swap', 'addAll', 'fill', 'rotate', 'copy']);

  // Collection families. 'list' is the List interface with an unknown implementation.
  const ARRAY_LISTS = new Set(['ArrayList', 'Vector', 'Stack', 'CopyOnWriteArrayList', 'AbstractList', 'ImmutableList']);
  const LINKED = new Set(['LinkedList']);
  const QUEUES = new Set(['ArrayDeque', 'Deque', 'Queue', 'PriorityQueue', 'ConcurrentLinkedQueue', 'ConcurrentLinkedDeque', 'LinkedBlockingQueue', 'ArrayBlockingQueue', 'BlockingQueue', 'PriorityBlockingQueue']);
  const HASHED = new Set(['Set', 'HashSet', 'LinkedHashSet', 'TreeSet', 'SortedSet', 'NavigableSet', 'EnumSet', 'BitSet', 'ConcurrentSkipListSet', 'Map', 'HashMap', 'LinkedHashMap',
    'TreeMap', 'SortedMap', 'NavigableMap', 'EnumMap', 'ConcurrentHashMap', 'ConcurrentMap', 'Hashtable', 'IdentityHashMap', 'WeakHashMap', 'Properties', 'ImmutableSet', 'ImmutableMap']);
  const LOOSE = new Set(['Collection', 'Iterable', 'AbstractCollection', 'Object', 'T', 'E']);
  const STRINGS = new Set(['String', 'StringBuilder', 'StringBuffer', 'CharSequence']);
  const INTERFACES = new Set(['List', 'Collection', 'Iterable', 'Queue', 'Deque', 'var', 'AbstractList', 'Set', 'Map']);

  // ---------- tokenizer ----------
  const OPS = ['>>>=', '<<=', '>>=', '...', '->', '::', '++', '--', '&&', '||', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<'];
  const ID_START = /[\p{L}_$]/u, ID_PART = /[\p{L}\p{N}_$]/u;
  function tokenize(src) {
    const T = [], n = src.length;
    let i = 0, line = 1;
    const lineText = l => (src.split('\n')[l - 1] || '');
    const fail = (msg, l, hint) => { throw new UserError(`Satır ${l}: ${msg}`, l, lineText(l), hint || null); };
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '﻿') { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') {
        const e = src.indexOf('*/', i + 2);
        if (e < 0) fail('Yorum (/* ... */) kapatılmamış.', line);
        for (let k = i; k < e; k++) if (src[k] === '\n') line++;
        i = e + 2; continue;
      }
      const start = i, l0 = line;
      if (src.startsWith('"""', i)) {
        let k = i + 3;
        while (k < n && !(src.startsWith('"""', k) && src[k - 1] !== '\\')) { if (src[k] === '\n') line++; k++; }
        if (k >= n) fail('Metin bloğu (""" ... """) kapatılmamış.', l0);
        i = k + 3; T.push({t: 'str', v: src.slice(start, i), line: l0, pos: start, end: i}); continue;
      }
      if (c === '"' || c === "'") {
        let k = i + 1;
        while (k < n && src[k] !== c) { if (src[k] === '\\') k++; else if (src[k] === '\n') break; k++; }
        if (k >= n || src[k] !== c) fail(c === '"' ? 'Metin kapatılmamış: tırnak işaretinin eşi eksik.' : 'Karakter sabiti kapatılmamış.', l0);
        i = k + 1; T.push({t: c === '"' ? 'str' : 'chr', v: src.slice(start, i), line: l0, pos: start, end: i}); continue;
      }
      if (ID_START.test(c)) {
        let k = i + 1;
        while (k < n && ID_PART.test(src[k])) k++;
        i = k; T.push({t: 'id', v: src.slice(start, i), line: l0, pos: start, end: i}); continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        const m = /^(0[xX][0-9a-fA-F_]+[lL]?|0[bB][01_]+[lL]?|[0-9][0-9_]*\.?[0-9_]*(?:[eE][+-]?[0-9]+)?[fFdDlL]?|\.[0-9][0-9_]*(?:[eE][+-]?[0-9]+)?[fFdD]?)/.exec(src.slice(i, i + 64));
        i += m[0].length; T.push({t: 'num', v: m[0], line: l0, pos: start, end: i}); continue;
      }
      // '>' is always a single token so that List<List<String>> closes correctly.
      const op = OPS.find(o => src.startsWith(o, i));
      if (op) { i += op.length; T.push({t: 'op', v: op, line: l0, pos: start, end: i}); continue; }
      if ('(){}[];,.@=<>!~?:+-*/&|^%'.includes(c)) { i++; T.push({t: 'op', v: c, line: l0, pos: start, end: i}); continue; }
      if (c === '#' || c === '`') fail(`Java kodunda kullanılamayan bir karakter var: ${c}`, l0, 'Kod Java değil gibi görünüyor; dil seçiciden doğru dili seç.');
      i++; // other characters (e.g. stray unicode) are ignored
    }
    return T;
  }
  // Matching bracket for every ( ) [ ] { } token.
  function brackets(T, src) {
    const M = new Array(T.length).fill(-1), stack = [];
    const pairs = {')': '(', ']': '[', '}': '{'};
    const lines = src.split('\n');
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (t.t !== 'op') continue;
      if (t.v === '(' || t.v === '[' || t.v === '{') stack.push(i);
      else if (pairs[t.v]) {
        const o = stack.pop();
        if (o === undefined || T[o].v !== pairs[t.v]) {
          const l = o === undefined ? t.line : T[o].line;
          throw new UserError(`Satır ${l}: Parantezler eşleşmiyor (${o === undefined ? 'fazladan ' + t.v : T[o].v + ' kapanmamış'}).`, l, lines[l - 1], 'Kodun tamamını yapıştırdığından emin ol.');
        }
        M[o] = i; M[i] = o;
      }
    }
    if (stack.length) {
      const o = stack[stack.length - 1], l = T[o].line;
      throw new UserError(`Satır ${l}: ${T[o].v} kapatılmamış.`, l, lines[l - 1], 'Kod yarıda kesilmiş olabilir; tamamını yapıştırdığından emin ol.');
    }
    return M;
  }

  // ---------- structure ----------
  function analyzeStructure(T, M) {
    const is = (i, v) => T[i] && T[i].v === v && (T[i].t === 'op' || T[i].t === 'id');
    const isId = i => T[i] && T[i].t === 'id';
    // Last token index of the statement that starts at i.
    function stmtEnd(i) {
      const t = T[i];
      if (!t) return T.length - 1;
      if (is(i, '{')) return M[i];
      if (t.t === 'id') {
        if (t.v === 'if' && is(i + 1, '(')) { let e = stmtEnd(M[i + 1] + 1); if (is(e + 1, 'else')) e = stmtEnd(e + 2); return e; }
        if ((t.v === 'for' || t.v === 'while' || t.v === 'switch' || t.v === 'synchronized') && is(i + 1, '(')) return stmtEnd(M[i + 1] + 1);
        if (t.v === 'do') {
          const e = stmtEnd(i + 1);
          if (is(e + 1, 'while') && is(e + 2, '(')) { const k = M[e + 2]; return is(k + 1, ';') ? k + 1 : k; }
          return e;
        }
        if (t.v === 'try') {
          let k = i + 1;
          if (is(k, '(')) k = M[k] + 1;
          if (!is(k, '{')) return k;
          let e = M[k];
          while (is(e + 1, 'catch') && is(e + 2, '(') && is(M[e + 2] + 1, '{')) e = M[M[e + 2] + 1];
          if (is(e + 1, 'finally') && is(e + 2, '{')) e = M[e + 2];
          return e;
        }
        if (is(i + 1, ':') && !KEYWORDS.has(t.v)) return stmtEnd(i + 2); // label: for (...)
      }
      for (let k = i; k < T.length; k++) {
        const x = T[k];
        if (x.t !== 'op') continue;
        if (x.v === '(' || x.v === '[' || x.v === '{') { k = M[k]; continue; }
        if (x.v === ';') return k;
        if (x.v === '}' || x.v === ')') return k - 1;
      }
      return T.length - 1;
    }

    // Classes and methods.
    const classes = [], methods = [];
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (t.t === 'id' && /^(class|interface|enum|record)$/.test(t.v) && !is(i - 1, '.') && isId(i + 1) && !(t.v === 'record' && !is(i + 2, '(') && !is(i + 2, '<'))) {
        let k = i + 2;
        while (k < T.length && !is(k, '{') && !is(k, ';')) { if (is(k, '(')) k = M[k]; k++; }
        if (is(k, '{')) classes.push({name: T[i + 1].v, start: k, end: M[k]});
      }
      if (!is(i, '{')) continue;
      let close = i - 1;
      if (isId(close) && !KEYWORDS.has(T[close].v)) { // ) throws A, B {
        let k = close;
        while (k > 0 && (isId(k) || is(k, '.') || is(k, ','))) { if (is(k, 'throws')) break; k--; }
        close = is(k, 'throws') && is(k - 1, ')') ? k - 1 : -1;
      }
      if (close < 0 || !is(close, ')')) continue;
      const open = M[close], name = open - 1;
      if (!isId(name) || CONTROL.has(T[name].v) || KEYWORDS.has(T[name].v) || is(name - 1, '.') || is(name - 1, 'new') || is(name - 1, 'record')) continue;
      methods.push({name: T[name].v, nameIdx: name, paramsOpen: open, paramsClose: close, start: i, end: M[i]});
    }
    const innermost = (list, idx, from = 'start') => {
      let best = null;
      for (const r of list) if (r[from] <= idx && idx <= r.end && (!best || r[from] >= best[from])) best = r;
      return best;
    };
    // The method whose body (or parameter list) contains idx.
    const methodOf = idx => {
      let best = null;
      for (const m of methods) if (m.paramsOpen <= idx && idx <= m.end && (!best || m.paramsOpen >= best.paramsOpen)) best = m;
      return best;
    };
    const classOf = idx => innermost(classes, idx);
    function whereOf(idx) {
      const m = methodOf(idx), c = classOf(m ? m.start : idx);
      if (m) return c && c.name !== m.name ? `${c.name}.${m.name}` : m.name;
      return c ? c.name : '<dosya>';
    }

    // Simple keys: `a`, `this.a`, `a.b` (not followed by a call).
    function keyAt(i) {
      if (!(isId(i) && (!KEYWORDS.has(T[i].v) || T[i].v === 'this'))) return null;
      if (is(i - 1, '.') || is(i - 1, '::')) return null;
      let k = i, parts = [T[i].v];
      while (is(k + 1, '.') && isId(k + 2) && !is(k + 3, '(')) { parts.push(T[k + 2].v); k += 2; }
      if (is(k + 1, '(')) return null; // a method call, not a variable
      if (parts[0] === 'this' && parts.length === 1) return null;
      return {key: parts.join('.'), end: k};
    }
    // Receiver of the call whose name token is at idx (T[idx-1] is '.').
    function receiver(idx) {
      if (!is(idx - 1, '.')) return null;
      let j = idx - 2;
      if (!isId(j)) return null;
      while (is(j - 1, '.') && isId(j - 2)) j -= 2;
      if (is(j - 1, '.') || is(j - 1, '::')) return null;
      const k = keyAt(j);
      return k && k.end === idx - 2 ? k.key : null;
    }
    // Head of a call chain like items.stream().filter(...) or Arrays.stream(arr).filter(...).
    function chainOf(idx) {
      let j = idx - 2, stream = false, calls = [];
      if (!is(idx - 1, '.')) return {key: null, stream, calls};
      for (;;) {
        if (is(j, ')')) {
          const o = M[j];
          if (!isId(o - 1)) return {key: null, stream, calls};
          calls.unshift(o - 1);
          if (T[o - 1].v === 'stream' || T[o - 1].v === 'parallelStream') stream = true;
          j = o - 1;
          if (is(j - 1, '.')) { j -= 2; continue; }
          // Arrays.stream(arr) / Stream.of(...)
          return {key: null, stream, calls};
        }
        if (isId(j)) {
          while (is(j - 1, '.') && isId(j - 2)) j -= 2;
          if (is(j - 1, '.')) { j -= 2; continue; }
          const k = keyAt(j);
          if (k && k.key === 'Arrays' && calls.length && T[calls[0]].v === 'stream') {
            const a = keyAt(calls[0] + 2);
            return {key: a && is(a.end + 1, ')') ? a.key : null, stream: true, calls, array: true};
          }
          return {key: k ? k.key : null, stream, calls};
        }
        return {key: null, stream, calls};
      }
    }

    // Loops: statements and lambda arguments of iteration methods.
    const loops = [];
    const idsIn = (a, b) => { const s = new Set(); for (let k = a; k <= b; k++) if (isId(k) && !KEYWORDS.has(T[k].v)) s.add(T[k].v); return s; };
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (t.t === 'id' && t.v === 'for' && is(i + 1, '(')) {
        const o = i + 1, c = M[o];
        let semi = -1, colon = -1;
        for (let k = o + 1; k < c; k++) {
          if (is(k, '(') || is(k, '[') || is(k, '{')) { k = M[k]; continue; }
          if (is(k, ';') && semi < 0) semi = k;
          if (is(k, ':') && colon < 0 && semi < 0) colon = k;
        }
        const bodyStart = c + 1, bodyEnd = stmtEnd(bodyStart);
        if (semi < 0 && colon > 0) {
          const v = isId(colon - 1) ? T[colon - 1].v : null;
          const it = keyAt(colon + 1);
          let iter = it && it.end === c - 1 ? it.key : null;
          let iterNote = null;
          if (!iter && isId(colon + 1)) { // for (X x : obj.getItems()) / Arrays.asList(a)
            iterNote = 'call';
          }
          loops.push({kind: 'foreach', at: i, regionStart: bodyStart, bodyStart, bodyEnd, vars: new Set(v ? [v] : []), iter, iterNote, method: methodOf(i), lambda: false});
        } else {
          const vars = idsIn(o + 1, semi < 0 ? c : semi);
          let iter = null;
          // i < a.length / i < a.size()
          if (semi > 0) {
            const semi2 = (() => { for (let k = semi + 1; k < c; k++) { if (is(k, '(')) { k = M[k]; continue; } if (is(k, ';')) return k; } return c; })();
            for (let k = semi + 1; k < semi2; k++) {
              if (is(k, '<') || is(k, '<=')) {
                const r = keyAt(k + 1);
                if (r && is(r.end + 1, '.') && is(r.end + 2, 'size') && is(r.end + 3, '(')) iter = r.key;
                else if (r && r.key.endsWith('.length')) iter = r.key.slice(0, -'.length'.length);
              }
            }
          }
          loops.push({kind: 'for', at: i, regionStart: semi > 0 ? semi : bodyStart, bodyStart, bodyEnd, vars, iter, method: methodOf(i), lambda: false});
        }
      } else if (t.t === 'id' && t.v === 'while' && is(i + 1, '(')) {
        // `} while (x);` that closes a do-while is not a loop of its own.
        if (is(i - 1, '}') && is(M[i - 1] - 1, 'do')) continue;
        const bodyStart = M[i + 1] + 1;
        loops.push({kind: 'while', at: i, regionStart: i + 1, bodyStart, bodyEnd: stmtEnd(bodyStart), vars: new Set(), iter: null, method: methodOf(i), lambda: false});
      } else if (t.t === 'id' && t.v === 'do' && !is(i - 1, '.')) {
        const e = stmtEnd(i);
        loops.push({kind: 'do', at: i, regionStart: i + 1, bodyStart: i + 1, bodyEnd: e, vars: new Set(), iter: null, method: methodOf(i), lambda: false});
      } else if (t.t === 'id' && ITER_METHODS.has(t.v) && is(i - 1, '.') && is(i + 1, '(')) {
        const o = i + 1, c = M[o];
        let arrow = -1;
        for (let k = o + 1; k < c; k++) {
          if (is(k, '(') && !is(M[k] + 1, '->')) { k = M[k]; continue; }
          if (is(k, '{') || is(k, '[')) { k = M[k]; continue; }
          if (is(k, '->')) { arrow = k; break; }
          if (is(k, ',')) break;
        }
        if (arrow < 0) continue;
        let bodyStart = arrow + 1, bodyEnd;
        if (is(bodyStart, '{')) bodyEnd = M[bodyStart];
        else {
          bodyEnd = c - 1;
          for (let k = bodyStart; k < c; k++) { if (is(k, '(') || is(k, '[') || is(k, '{')) { k = M[k]; continue; } if (is(k, ',')) { bodyEnd = k - 1; break; } }
        }
        const ch = chainOf(i);
        loops.push({kind: 'lambda', at: i, regionStart: bodyStart, bodyStart, bodyEnd, vars: idsIn(o + 1, arrow - 1), iter: ch.key, method: methodOf(i), lambda: true, call: t.v});
      }
    }
    // Loops that run idx again and again, innermost first, within the same method.
    function loopsAt(idx) {
      const m = methodOf(idx);
      return loops.filter(l => l.regionStart <= idx && idx <= l.bodyEnd && l.method === m).sort((a, b) => b.regionStart - a.regionStart);
    }

    // Declarations: `Type<...>[] name` followed by = ; , ) :
    const decls = [];
    function typeAt(i) {
      if (!isId(i) || is(i - 1, '.') || is(i - 1, 'new') || is(i - 1, '::')) return null;
      if (KEYWORDS.has(T[i].v) && !PRIMITIVES.has(T[i].v)) return null;
      let k = i, base = T[i].v;
      while (is(k + 1, '.') && isId(k + 2)) { k += 2; base = T[k].v; }
      let gen = null;
      if (is(k + 1, '<')) {
        let depth = 0, j = k + 1;
        for (; j < T.length; j++) {
          const x = T[j];
          if (x.v === '<') depth++;
          else if (x.v === '>') { depth--; if (!depth) break; }
          else if (!(x.t === 'id' || x.v === '.' || x.v === ',' || x.v === '?' || x.v === '&' || x.v === '[' || x.v === ']')) return null;
        }
        if (depth) return null;
        gen = [k + 2, j - 1];
        k = j;
      }
      let array = 0;
      while (is(k + 1, '[') && is(k + 2, ']')) { array++; k += 2; }
      if (is(k + 1, '...')) { array++; k++; }
      if (!isId(k + 1) || KEYWORDS.has(T[k + 1].v)) return null;
      if (!(is(k + 2, '=') || is(k + 2, ';') || is(k + 2, ',') || is(k + 2, ')') || is(k + 2, ':'))) return null;
      return {base, gen, array, nameIdx: k + 1};
    }
    const text = (a, b) => (a > b || !T[a] || !T[b]) ? '' : T[a].src.slice(T[a].pos, T[b].end);
    for (let i = 0; i < T.length; i++) {
      const d = typeAt(i);
      if (!d) continue;
      const nameIdx = d.nameIdx;
      let impl = null, arrayInit = false, initList = null;
      if (is(nameIdx + 1, '=')) {
        const j = nameIdx + 2;
        if (is(j, 'new') && isId(j + 1)) {
          let k = j + 1, b = T[k].v;
          while (is(k + 1, '.') && isId(k + 2)) { k += 2; b = T[k].v; }
          impl = PRIMITIVES.has(b) || (is(k + 1, '[')) ? null : b;
          if (is(k + 1, '[') || PRIMITIVES.has(b)) arrayInit = true;
        } else if (is(j, '{')) arrayInit = true;
        else if ((is(j, 'List') || is(j, 'Arrays') || is(j, 'Collections')) && is(j + 1, '.') && isId(j + 2)) {
          const f = T[j + 2].v;
          if (/^(of|asList|copyOf|emptyList|singletonList|unmodifiableList|synchronizedList|nCopies)$/.test(f)) impl = 'ImmutableList';
          if (T[j].v === 'Arrays' && f === 'asList') initList = true;
        } else if ((is(j, 'Set') || is(j, 'Map')) && is(j + 1, '.')) impl = 'Immutable' + T[j].v;
        else if (isId(j) && is(j + 1, '.') && isId(j + 2)) {
          // x.stream()...collect(Collectors.toList()) / .toList()
          for (let k = j; k < T.length && !is(k, ';'); k++) {
            if (is(k, '(')) { if (is(k - 1, 'toList') || is(k - 1, 'toCollection') && is(k + 1, 'ArrayList')) impl = 'ArrayList'; if (is(k - 1, 'toSet')) impl = 'HashSet'; if (is(k - 1, 'toMap') || is(k - 1, 'groupingBy')) impl = 'HashMap'; }
          }
        }
      }
      let base = d.base;
      if (base === 'var' && arrayInit) d.array = 1;
      const m = methodOf(nameIdx);
      decls.push({name: T[nameIdx].v, base, gen: d.gen, array: d.array || (arrayInit && base === 'var' ? 1 : 0), idx: nameIdx, impl,
        method: m, field: !m, param: m ? nameIdx < m.start : false});
    }
    function declOf(key, idx) {
      let name = key, fieldOnly = false;
      if (key.startsWith('this.')) { name = key.slice(5); fieldOnly = true; }
      if (name.includes('.')) return null;
      if (!fieldOnly) {
        // Local variables and parameters of the enclosing methods (innermost first), declared before idx.
        let m = methodOf(idx);
        while (m) {
          const own = decls.filter(d => d.name === name && d.method === m && d.idx < idx);
          if (own.length) return own[own.length - 1];
          const outer = methods.filter(x => x !== m && x.start <= m.paramsOpen && m.end <= x.end);
          m = outer.sort((a, b) => b.start - a.start)[0] || null;
        }
      }
      const fields = decls.filter(d => d.name === name && d.field);
      return fields.length ? fields[fields.length - 1] : null;
    }
    // Collection family of a key at idx.
    function kindOf(key, idx) {
      const d = declOf(key, idx);
      if (!d) return {cat: 'unknown', decl: null, type: null};
      if (d.array) return {cat: 'array', decl: d, type: d.base + '[]'};
      const eff = INTERFACES.has(d.base) && d.impl ? d.impl : d.base;
      const typeText = d.base + (d.gen ? '<' + text(d.gen[0], d.gen[1]) + '>' : '');
      let cat = 'other';
      if (LINKED.has(eff)) cat = 'linked';
      else if (ARRAY_LISTS.has(eff)) cat = 'arraylist';
      else if (eff === 'List') cat = 'list';
      else if (QUEUES.has(eff)) cat = 'queue';
      else if (HASHED.has(eff) || /Set$|Map$/.test(eff)) cat = 'hash';
      else if (LOOSE.has(eff) || eff === 'var') cat = 'collection';
      else if (STRINGS.has(eff)) cat = 'string';
      else if (PRIMITIVES.has(eff) || /^(Integer|Long|Double|Float|Boolean|Character|Byte|Short)$/.test(eff)) cat = 'scalar';
      return {cat, decl: d, type: typeText, impl: d.impl};
    }
    // Element type of a declared generic collection (List<String> → String).
    function elemOf(d) {
      if (!d || !d.gen) return null;
      const s = text(d.gen[0], d.gen[1]);
      let depth = 0;
      for (const ch of s) { if (ch === '<') depth++; else if (ch === '>') depth--; else if (ch === ',' && !depth) return null; }
      return s.replace(/^\?\s*extends\s+/, '');
    }
    // Does `key` change between tokens a and b? (assignment, mutating method, Collections.sort(key) …)
    // `this.items` and `items` name the same field.
    const plain = k => k.replace(/^this\./, '');
    function mutatedIn(a, b, key, except = []) {
      const want = plain(key), first = want.split('.')[0];
      for (let k = a; k <= b; k++) {
        if ((T[k].v !== first && T[k].v !== 'this') || is(k - 1, '.')) continue;
        const kk = keyAt(k);
        if (!kk || plain(kk.key) !== want) continue;
        const e = kk.end;
        if (is(e + 1, '=') || is(e + 1, '+=') || is(e + 1, '-=') || is(e + 1, '++') || is(e + 1, '--')) return true;
        if (is(e + 1, '[') && /^([-+*\/%&|^]?=|\+\+|--)$/.test((T[M[e + 1] + 1] || {}).v || '')) return true; // a[i] = …
        if (is(e + 1, '.') && isId(e + 2) && MUTATORS.has(T[e + 2].v) && is(e + 3, '(') && !except.includes(e + 2)) return true;
        if (is(k - 1, '(') && isId(k - 2) && COLLECTIONS_MUTATORS.has(T[k - 2].v) && is(k - 3, '.') && is(k - 4, 'Collections') && !except.includes(k - 2)) return true;
      }
      return false;
    }
    return {stmtEnd, classes, methods, methodOf, whereOf, keyAt, receiver, chainOf, loops, loopsAt, decls, declOf, kindOf, elemOf, mutatedIn, text, is, isId};
  }

  // ---------- analysis ----------
  function analyze(src) {
    if (!src.trim()) throw new UserError('Kod alanı boş. Java kodu yapıştır veya hazır örneklerden birini seç.');
    if (src.length > 2000000) throw new UserError('Kod çok uzun (en fazla 2 MB).');
    const T = tokenize(src);
    T.forEach(t => { t.src = src; });
    if (!T.length) throw new UserError('Kodda yalnızca yorum var. Java kodu yapıştır.');
    // Python (def f(...):) or JavaScript (function f, const x =) pasted with the wrong language selected.
    const foreign = T.some((t, i) => t.t === 'id' && !(T[i - 1] && T[i - 1].v === '.') && (
      (t.v === 'def' && T[i + 1] && T[i + 1].t === 'id' && T[i + 2] && T[i + 2].v === '(') || t.v === 'elif'
      || (t.v === 'function' && T[i + 1] && T[i + 1].t === 'id' && T[i + 2] && T[i + 2].v === '(')
      || ((t.v === 'const' || t.v === 'let') && T[i + 1] && T[i + 1].t === 'id' && T[i + 2] && T[i + 2].v === '=')));
    if (foreign) throw new UserError('Bu kod Java gibi görünmüyor.', null, null, 'Dil seçiciden doğru dili seç (Python veya JavaScript).');
    const M = brackets(T, src);
    const X = analyzeStructure(T, M);
    const {is, isId, text} = X;
    const lines = src.split('\n');
    // Source of the statement that holds token i (a stream chain over several lines is shown whole, up to 4 lines).
    const lineText = i => {
      let k = i - 1;
      while (k >= 0) {
        if (is(k, ')') || is(k, ']')) { k = M[k] - 1; continue; }
        if (is(k, ';') || is(k, '{') || is(k, '}')) break;
        k--;
      }
      const a = T[k + 1].line;
      let e = i;
      for (let j = i; j < T.length; j++) { if (is(j, '(') || is(j, '[')) { j = M[j]; continue; } if (is(j, ';') || is(j, '{') || is(j, '}')) { e = is(j, ';') ? j : j - 1; break; } }
      const b = T[Math.max(i, e)].line;
      if (a === b || b - a > 3 || a > T[i].line) return (lines[T[i].line - 1] || '').trim();
      return lines.slice(a - 1, b).map(l => l.trim()).reduce((x, y) => x + (y.startsWith('.') ? '' : ' ') + y);
    };
    const found = new Map();

    function add(kind, name, idx, before, after, extra = {}) {
      const where = X.whereOf(idx);
      const k = [kind, name, where, extra.groupLine || ''].join('|');
      const certain = extra.certain !== false;
      let f = found.get(k);
      if (!f) found.set(k, f = {kind, name, where, lineNos: [], safe: false, static: true, inLoop: extra.inLoop !== false, sourceParam: null, examples: [], lang: 'java',
        certain, confidence: certain ? 'kesin' : 'olasi', typeNote: null,
        reason: /^(nestedpair|sortinloop|aggloop)$/.test(kind) ? 'Algoritma önerisi: otomatik uygulanmaz ve doğrulanmaz.' : 'Statik öneri: Java kodu derlenmedi ve çalıştırılmadı; davranış ve hız ölçülmedi.'});
      for (const [key, v] of Object.entries(extra)) if (!['certain', 'lines', 'groupLine', 'inLoop'].includes(key)) f[key] = v;
      if (!certain) { f.certain = false; f.confidence = 'olasi'; }
      if (f.certain) f.typeNote = null; // the note only explains why a finding is "possible"
      const line = T[idx].line;
      for (const l of [line, ...(extra.lines || [])]) if (!f.lineNos.includes(l)) f.lineNos.push(l);
      if (f.examples.length < 3 && !f.examples.some(e => e.line === line)) f.examples.push({line, before, after});
    }
    const short = k => k.split('.').pop();
    const typed = (d, fallback = 'var') => (X.elemOf(d) || null) ? null : fallback;
    const setDecl = (k, d, name) => { const e = X.elemOf(d); return e ? `Set<${e}> ${name} = new HashSet<>(${k});` : `var ${name} = new HashSet<>(${k});`; };
    const certainNote = (info, k) => info.cat === 'unknown' ? `\`${k}\` için bir tür bildirimi bulunamadı (ör. üst sınıftan geliyor); bir List ise öneri geçerlidir.`
      : info.cat === 'collection' ? `\`${k}\` \`${info.type}\` olarak bildirilmiş; gerçek nesne bir List ise öneri geçerlidir, zaten bir Set ise değildir.`
      : info.cat === 'list' ? `\`${k}\` \`${info.type}\` olarak bildirilmiş ve hangi List sınıfı olduğu bu dosyadan görülemiyor.` : null;
    // Operand text around a comparison: scans to the nearest boundary.
    const BOUND = new Set(['&&', '||', '?', ':', ',', ';', '->', 'return', '!', '=', '(', '{', '}']);
    function leftOperand(i) {
      let k = i - 1;
      while (k >= 0) {
        if (is(k, ')') || is(k, ']')) { k = M[k] - 1; continue; }
        if (T[k].t === 'op' && (BOUND.has(T[k].v) || T[k].v === '==' || T[k].v === '!=')) break;
        if (T[k].t === 'id' && BOUND.has(T[k].v)) break;
        k--;
      }
      return [k + 1, i - 1];
    }
    function rightOperand(i) {
      let k = i + 1;
      while (k < T.length) {
        if (is(k, '(') || is(k, '[')) { k = M[k] + 1; continue; }
        if ((T[k].t === 'op' && (BOUND.has(T[k].v) || T[k].v === ')' || T[k].v === ']' || T[k].v === '==' || T[k].v === '!=')) && !is(k, '!')) break;
        k++;
      }
      return [i + 1, k - 1];
    }
    // Finds `p.x() == other`, `p.x().equals(other)` or `other.equals(p.x())` in [a, b]; p is the element variable.
    function keyCompare(a, b, vars) {
      for (let k = a; k <= b; k++) {
        let L = null, R = null;
        if (is(k, '==')) { L = leftOperand(k); R = rightOperand(k); }
        else if (is(k, 'equals') && is(k - 1, '.') && is(k + 1, '(')) { L = leftOperand(k - 1); L[1] = k - 2; R = [k + 2, M[k + 1] - 1]; }
        else continue;
        if (L[0] > L[1] || R[0] > R[1]) continue;
        const usesVar = ([s, e]) => isId(s) && vars.has(T[s].v) && !is(s - 1, '.');
        if (usesVar(L) && !usesVar(R)) return {elem: L, other: R, op: T[k].v, at: k};
        if (usesVar(R) && !usesVar(L)) return {elem: R, other: L, op: T[k].v, at: k};
      }
      return null;
    }
    const after = (range) => text(range[0], range[1]);
    const prop = (range) => { const s = after(range); const v = T[range[0]].v; return s.slice(v.length) || ''; };

    let methodCount = X.methods.length, classCount = X.classes.length;

    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      const loops = X.loopsAt(i);
      const loop = loops[0];
      const bound = new Set(loops.flatMap(l => [...l.vars]));
      const isCall = t.t === 'id' && is(i + 1, '(') && is(i - 1, '.');
      const args = () => {
        const o = i + 1, c = M[o], out = [];
        let s = o + 1;
        for (let k = o + 1; k < c; k++) { if (is(k, '(') || is(k, '[') || is(k, '{')) { k = M[k]; continue; } if (is(k, ',')) { out.push([s, k - 1]); s = k + 1; } }
        if (s <= c - 1) out.push([s, c - 1]);
        return out;
      };
      const declaredInside = (info, l) => info.decl && info.decl.idx >= l.bodyStart && info.decl.idx <= l.bodyEnd;

      if (isCall && loop) {
        const m = t.v, recv = X.receiver(i), A = args();
        const local = recv && bound.has(recv.split('.')[0]);
        // 1) contains / indexOf(x) != -1 on a list inside a loop
        const nextCmp = () => {
          const c = M[i + 1];
          const nx = T[c + 1], nx2 = T[c + 2], nx3 = T[c + 3];
          if (!nx) return false;
          if ((nx.v === '!=' || nx.v === '==' || nx.v === '>' || nx.v === '<=') && nx2 && (nx2.v === '-' && nx3 && nx3.v === '1')) return true;
          if ((nx.v === '>=' || nx.v === '<') && nx2 && nx2.v === '0') return true;
          return false;
        };
        if ((m === 'contains' || (m === 'indexOf' && nextCmp())) && recv && !local && A.length === 1) {
          const info = X.kindOf(recv, i);
          const literal = T[A[0][0]].t === 'str' || T[A[0][0]].t === 'chr';
          const linear = ['arraylist', 'list', 'linked', 'queue'].includes(info.cat);
          // Unknown receivers such as CharSet.ASCII_NUMERIC (a constant of a custom class) are skipped.
          const maybe = info.cat === 'collection' || (info.cat === 'unknown' && !literal && !/^[A-Z]/.test(recv));
          if ((linear || maybe) && !declaredInside(info, loop)) {
            const arg = after(A[0]);
            const grows = X.mutatedIn(loop.bodyStart, loop.bodyEnd, recv);
            const name = short(recv) + 'Kume';
            const sugg = grows
              ? `${X.elemOf(info.decl) ? `Set<${X.elemOf(info.decl)}>` : 'Set<...>'} ${name} = new HashSet<>(${recv});  // ${recv} döngüde büyüyor: eklerken ${name}.add(...) ile birlikte güncelle\n... ${name}.contains(${arg}) ...`
              : `${setDecl(recv, info.decl, name)}  // döngüden önce bir kez\n... ${name}.contains(${arg}) ...`;
            add('java_contains', recv, i, lineText(i), sugg, {certain: linear, typeNote: certainNote(info, recv), recvType: info.type, method: m, grows});
          }
        } else if ((m === 'indexOf' || m === 'lastIndexOf') && recv && !local && A.length === 1) {
          // 2) indexOf used as a position inside a loop
          const info = X.kindOf(recv, i);
          const literal = T[A[0][0]].t === 'str' || T[A[0][0]].t === 'chr';
          const linear = ['arraylist', 'list', 'linked'].includes(info.cat);
          if ((linear || info.cat === 'collection' || (info.cat === 'unknown' && !literal)) && !declaredInside(info, loop)) {
            const e = X.elemOf(info.decl), name = short(recv) + 'Konum', arg = after(A[0]);
            const put = m === 'indexOf' ? 'putIfAbsent' : 'put';
            add('java_indexof', recv, i, lineText(i), `Map<${e || '...'}, Integer> ${name} = new HashMap<>();\nfor (int i = 0; i < ${recv}.size(); i++) ${name}.${put}(${recv}.get(i), i);  // bir kez\n... ${name}.getOrDefault(${arg}, -1) ...`,
              {certain: linear, typeNote: certainNote(info, recv), recvType: info.type, method: m});
          }
        }
        // 3) remove(0) / add(0, x) on an array-backed list inside a loop
        if (recv && ((m === 'remove' && A.length === 1 && after(A[0]) === '0') || (m === 'add' && A.length === 2 && after(A[0]) === '0'))) {
          const info = X.kindOf(recv, i);
          if (info.cat === 'arraylist' || info.cat === 'list') {
            const e = X.elemOf(info.decl);
            const front = m === 'remove';
            const sugg = front
              ? `Deque<${e || '...'}> ${short(recv)} = new ArrayDeque<>(...);  // ArrayList yerine\n... ${short(recv)}.pollFirst() ...  // O(1), elemanları kaydırmaz`
              : `Deque<${e || '...'}> ${short(recv)} = new ArrayDeque<>();  // ArrayList yerine\n${short(recv)}.addFirst(${after(A[1])});  // O(1)`;
            add(front ? 'java_remove0' : 'java_add0', recv, i, lineText(i), sugg, {certain: info.cat === 'arraylist', typeNote: certainNote(info, recv), recvType: info.type});
          }
        }
        // 4) LinkedList.get(i) inside a loop
        if (m === 'get' && recv && A.length === 1 && !local) {
          const info = X.kindOf(recv, i);
          if (info.cat === 'linked') {
            const e = X.elemOf(info.decl) || 'var';
            add('java_linkedget', recv, i, lineText(i), `for (${e} eleman : ${recv}) { ... }  // sırayla gezmek için iterator: her adım O(1)\n// veya rastgele erişim gerekiyorsa: List<${X.elemOf(info.decl) || '...'}> ${short(recv)} = new ArrayList<>(...);`,
              {certain: true, recvType: info.type});
          }
        }
        // 5) stream lookups: R.stream().filter(x -> x.k == key).findFirst() / .count() / anyMatch(...)
        if ((m === 'filter' || m === 'anyMatch' || m === 'noneMatch') && loop) {
          const ch = X.chainOf(i);
          const c = M[i + 1];
          const nextCall = is(c + 1, '.') && isId(c + 2) ? T[c + 2].v : null;
          const own = X.loops.find(l => l.at === i);
          if (ch.key && ch.stream && own && !bound.has(ch.key.split('.')[0])) {
            const cmp = keyCompare(own.bodyStart, own.bodyEnd, own.vars);
            const kind = m === 'filter' && nextCall === 'count' ? 'java_count' : (m !== 'filter' || /^(findFirst|findAny)$/.test(nextCall || '')) ? 'java_lookup' : null;
            if (cmp && cmp.op !== '!=' && kind) {
              const info = X.kindOf(ch.key, i);
              if (info.cat !== 'hash') {
                const p = T[cmp.elem[0]].v, pr = prop(cmp.elem), look = after(cmp.other), e = X.elemOf(info.decl) || 'T';
                const map = short(ch.key) + (kind === 'java_count' ? 'Sayim' : m === 'filter' ? 'Harita' : 'Anahtarlar');
                const sugg = kind === 'java_count'
                  ? `Map<Object, Long> ${map} = new HashMap<>();\nfor (${e} ${p} : ${ch.key}) ${map}.merge(${p}${pr}, 1L, Long::sum);  // bir kez\n... ${map}.getOrDefault(${look}, 0L) ...`
                  : m === 'filter'
                    ? `Map<Object, ${e}> ${map} = new HashMap<>();\nfor (${e} ${p} : ${ch.key}) ${map}.putIfAbsent(${p}${pr}, ${p});  // bir kez (ilk kaydı korur)\n... Optional.ofNullable(${map}.get(${look})) ...`
                    : `Set<Object> ${map} = new HashSet<>();\nfor (${e} ${p} : ${ch.key}) ${map}.add(${p}${pr});  // bir kez\n... ${m === 'noneMatch' ? '!' : ''}${map}.contains(${look}) ...`;
                add(kind, ch.key, i, lineText(i), sugg, {method: m, terminal: nextCall, certain: true});
              }
            }
          }
        }
        // 6) Collections.frequency(R, x) inside a loop
        if (m === 'frequency' && is(i - 2, 'Collections') && A.length === 2) {
          const k = X.keyAt(A[0][0]);
          if (k && k.end === A[0][1] && !bound.has(k.key.split('.')[0])) {
            const info = X.kindOf(k.key, i);
            const e = X.elemOf(info.decl) || 'Object';
            add('java_count', k.key, i, lineText(i), `Map<${e}, Integer> ${short(k.key)}Sayim = new HashMap<>();\nfor (${e} x : ${k.key}) ${short(k.key)}Sayim.merge(x, 1, Integer::sum);  // bir kez\n... ${short(k.key)}Sayim.getOrDefault(${after(A[1])}, 0) ...`, {method: 'frequency', certain: info.cat !== 'hash'});
          }
        }
        // 7) sorting inside a loop: Collections.sort(R), R.sort(...), Arrays.sort(R)
        let sortKey = null, sortAt = i;
        if (m === 'sort' && (is(i - 2, 'Collections') || is(i - 2, 'Arrays')) && A.length >= 1) { const k = X.keyAt(A[0][0]); if (k && k.end === A[0][1]) sortKey = k.key; }
        else if (m === 'sort' && recv && A.length <= 1) sortKey = recv;
        // A comparator that reads values changed in the loop (e.g. ranks) sorts differently on every turn.
        const cmpArg = sortKey ? (is(i - 2, 'Collections') || is(i - 2, 'Arrays') ? A[1] : A[0]) : null;
        const cmpChanges = cmpArg && (() => { for (let k = cmpArg[0]; k <= cmpArg[1]; k++) if (isId(k) && !is(k - 1, '.') && X.mutatedIn(loop.bodyStart, loop.bodyEnd, T[k].v, [i])) return true; return false; })();
        if (sortKey && !bound.has(sortKey.split('.')[0]) && !loop.lambda && !cmpChanges) {
          const info = X.kindOf(sortKey, i);
          if (!declaredInside(info, loop) && info.cat !== 'hash') {
            const added = X.mutatedIn(loop.bodyStart, loop.bodyEnd, sortKey, [sortAt]);
            const e = X.elemOf(info.decl) || '...';
            if (added && (info.cat === 'arraylist' || info.cat === 'list' || info.cat === 'unknown' || info.cat === 'collection')) {
              add('java_addsort', sortKey, i, lineText(i), `// Sıralı tutmak için her eklemeden sonra baştan sıralamak yerine:\nint konum = Collections.binarySearch(${sortKey}, yeni);\n${sortKey}.add(konum < 0 ? -konum - 1 : konum, yeni);  // O(log n) arama + kaydırma\n// Yalnızca en küçük/en büyük gerekiyorsa: PriorityQueue<${e}>, sıralı ve tekrarsızsa: TreeSet<${e}>`,
                {certain: info.cat !== 'unknown' && info.cat !== 'collection'});
            } else if (!added) {
              const arr = info.cat === 'array';
              add('sortinloop', sortKey, i, lineText(i), arr
                ? `${info.decl ? info.decl.base + '[]' : 'var'} ${short(sortKey)}Sirali = ${sortKey}.clone();\nArrays.sort(${short(sortKey)}Sirali);  // döngüden önce bir kez`
                : `List<${e}> ${short(sortKey)}Sirali = new ArrayList<>(${sortKey});\nCollections.sort(${short(sortKey)}Sirali);  // döngüden önce bir kez`);
            }
          }
        }
        // 8) Collections.max/min(R) or R.stream()...max/min/sum/average() inside a loop
        let aggKey = null, func = null;
        if ((m === 'max' || m === 'min') && is(i - 2, 'Collections') && A.length >= 1) { const k = X.keyAt(A[0][0]); if (k && k.end === A[0][1]) { aggKey = k.key; func = m; } }
        else if (/^(max|min|sum|average|count)$/.test(m) && !(m === 'count' && false)) {
          const ch = X.chainOf(i);
          if (ch.key && ch.stream && !ch.calls.some(c => T[c].v === 'filter') && m !== 'count') { aggKey = ch.key; func = m; }
        }
        if (aggKey && !bound.has(aggKey.split('.')[0]) && !loop.lambda && aggKey !== loop.iter) {
          const info = X.kindOf(aggKey, i);
          if (!declaredInside(info, loop) && !X.mutatedIn(loop.bodyStart, loop.bodyEnd, aggKey)) {
            const start = is(i - 2, 'Collections') ? i - 2 : (() => { let k = i; while (k > 0 && !(X.keyAt(k) && X.keyAt(k).key === aggKey && !is(k - 1, '.'))) k--; return k; })();
            const expr = text(start, M[i + 1]);
            const v = func === 'max' ? 'enBuyuk' : func === 'min' ? 'enKucuk' : func === 'sum' ? 'toplam' : 'ortalama';
            add('aggloop', aggKey, i, lineText(i), `var ${v} = ${expr};  // döngüden önce bir kez\n... ${v} ...`, {func});
          }
        }
      }
      // 9) removeAll / retainAll with a list argument (each element is searched in the argument)
      if (isCall && (t.v === 'removeAll' || t.v === 'retainAll')) {
        const recv = X.receiver(i), A = args();
        if (recv && A.length === 1) {
          const rinfo = X.kindOf(recv, i);
          const k = X.keyAt(A[0][0]);
          if (k && k.end === A[0][1] && ['arraylist', 'list', 'linked', 'unknown', 'collection'].includes(rinfo.cat)) {
            const info = X.kindOf(k.key, i);
            const linear = ['arraylist', 'list', 'linked', 'queue'].includes(info.cat);
            // Only when the argument is known to be a list: a Collection parameter is often already a Set.
            if (linear) {
              add('java_removeall', k.key, i, lineText(i), `${recv}.${t.v}(new HashSet<>(${k.key}));  // her eleman HashSet'te ortalama O(1) aranır`,
                {certain: linear && ['arraylist', 'list', 'linked'].includes(rinfo.cat), typeNote: certainNote(info, k.key), method: t.v, inLoop: !!loop, target: recv});
            }
          }
        }
      }
      // 10) String += inside a loop
      if (loop && !loop.lambda && t.t === 'id' && !is(i - 1, '.') && (is(i + 1, '+=') || (is(i + 1, '=') && is(i + 2, t.v) && is(i + 3, '+')))) {
        const k = X.keyAt(i);
        if (k && k.end === i) {
          const info = X.kindOf(t.v, i);
          if (info.decl && info.decl.base === 'String' && !info.decl.array && !declaredInside(info, loop)) {
            const rhs = is(i + 1, '+=') ? [i + 2, X.stmtEnd(i) - (is(X.stmtEnd(i), ';') ? 1 : 0)] : [i + 4, X.stmtEnd(i) - (is(X.stmtEnd(i), ';') ? 1 : 0)];
            add('java_strconcat', t.v, i, lineText(i), `StringBuilder ${t.v}Sb = new StringBuilder(${t.v});  // döngüden önce\n... ${t.v}Sb.append(${after(rhs)}); ...\n${t.v} = ${t.v}Sb.toString();  // döngüden sonra bir kez`, {certain: true});
          }
        }
      }
    }

    // 11) nested loops: same collection (pair search) or a different one searched by key (join).
    for (const inner of X.loops) {
      if (inner.lambda) continue;
      const outers = X.loops.filter(o => o !== inner && o.method === inner.method && o.bodyStart <= inner.at && inner.bodyEnd <= o.bodyEnd);
      if (!outers.length) continue;
      const outer = outers.sort((a, b) => b.bodyStart - a.bodyStart)[0];
      let hasEq = false, hasSum = false, exit = false, counter = false;
      for (let k = inner.bodyStart; k <= inner.bodyEnd; k++) {
        if (is(k, '==') || (is(k, 'equals') && is(k - 1, '.'))) {
          hasEq = true;
          const l = T[k].line;
          for (let j = inner.bodyStart; j <= inner.bodyEnd; j++) if (T[j].line === l && is(j, '+')) hasSum = true;
        }
        if (is(k, 'break') || is(k, 'return')) exit = true;
        if (is(k, '++') || is(k, '+=')) counter = true;
      }
      if (!outer.lambda && outer.iter && outer.iter === inner.iter && hasEq) {
        const a = outer.iter, variant = hasSum ? 'sum' : hasEq ? 'equal' : 'generic';
        const info = X.kindOf(a, inner.at);
        const e = info.cat === 'array' && info.decl ? info.decl.base : (X.elemOf(info.decl) || 'Integer');
        const box = {int: 'Integer', long: 'Long', double: 'Double', char: 'Character'}[e] || e;
        const sugg = variant === 'sum'
          ? `Map<${box}, Integer> gorulen = new HashMap<>();\nfor (int i = 0; i < ${info.cat === 'array' ? a + '.length' : a + '.size()'}; i++) {\n  ${e} x = ${info.cat === 'array' ? a + '[i]' : a + '.get(i)'};\n  Integer j = gorulen.get(hedef - x);\n  if (j != null) { /* çift bulundu: j, i */ }\n  gorulen.putIfAbsent(x, i);\n}`
          : variant === 'equal'
            ? `Set<${box}> gorulen = new HashSet<>();\nfor (${e} x : ${a}) {\n  if (!gorulen.add(x)) { /* tekrar bulundu */ }\n}`
            : `// Her çifti denemek yerine:\n// - eşitlik/toplam aranıyorsa: HashMap veya HashSet ile tek geçiş\n// - sıra/uzaklık aranıyorsa: ${a} bir kez sıralanıp iki işaretçi`;
        add('nestedpair', a, outer.at, `${lineText(outer.at)} / ${lineText(inner.at)}`, sugg, {variant, lines: [T[inner.at].line], groupLine: T[outer.at].line});
      } else if (inner.kind === 'foreach' && inner.iter && inner.iter !== outer.iter && hasEq && !bound(outer).has(inner.iter.split('.')[0])) {
        const info = X.kindOf(inner.iter, inner.at);
        if (info.cat === 'hash' || declaredIn(info, outer)) continue;
        const cmp = keyCompare(inner.bodyStart, inner.bodyEnd, inner.vars);
        if (!cmp || cmp.op === '!=') continue;
        // The compared value must come from the outer loop (otherwise the search is the same every time).
        const otherIds = new Set(); for (let k = cmp.other[0]; k <= cmp.other[1]; k++) if (isId(k)) otherIds.add(T[k].v);
        if (![...outer.vars].some(v => otherIds.has(v))) continue;
        const p = T[cmp.elem[0]].v, pr = prop(cmp.elem), look = after(cmp.other), e = X.elemOf(info.decl) || 'var';
        const map = short(inner.iter);
        if (exit) add('java_lookup', inner.iter, inner.at, lineText(inner.at), `Map<Object, ${e === 'var' ? 'Object' : e}> ${map}Harita = new HashMap<>();\nfor (${e} ${p} : ${inner.iter}) ${map}Harita.putIfAbsent(${p}${pr}, ${p});  // döngülerden önce bir kez\n... ${map}Harita.get(${look}) ...  // iç döngü yerine`,
          {method: 'loop', lines: [T[cmp.at].line], certain: true});
        else if (counter) add('java_count', inner.iter, inner.at, lineText(inner.at), `Map<Object, Integer> ${map}Sayim = new HashMap<>();\nfor (${e} ${p} : ${inner.iter}) ${map}Sayim.merge(${p}${pr}, 1, Integer::sum);  // döngülerden önce bir kez\n... ${map}Sayim.getOrDefault(${look}, 0) ...  // iç döngü yerine`,
          {method: 'loop', lines: [T[cmp.at].line], certain: true});
      }
    }
    function bound(l) { return l.vars; }
    function declaredIn(info, l) { return info.decl && info.decl.idx >= l.bodyStart && info.decl.idx <= l.bodyEnd; }

    const findings = [...found.values()].sort((x, y) => x.lineNos[0] - y.lineNos[0]).map((f, i) => ({...f, id: 'f' + i, lineNos: f.lineNos.sort((a, b) => a - b)}));
    const P = {functions: methodCount, classes: classCount, fname: null, params: [], lines};
    return {mode: 'static', lang: 'java', dialect: 'java', normSrc: src, P,
      modeReason: 'Java kodu tarayıcıda derlenip çalıştırılamadığı için yalnızca statik analiz yapıldı: hız, bellek ve davranış ölçülmedi. Bildirilen türler (ör. `List<String> ad = new ArrayList<>()`) okunduğu için türü belli olan bulgular kesin, türü bu dosyadan görülemeyenler olası olarak işaretlenir.',
      findings};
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
    if (m.op === 'analyze') return analyze(m.src);
    if (m.op === 'meta') {
      const engine = typeof navigator !== 'undefined' && navigator.userAgent ? navigator.userAgent : (typeof process !== 'undefined' ? 'Node ' + process.version : 'bilinmiyor');
      return {version: VERSION, language: 'Java', runtime: 'StructScope Java ayrıştırıcısı ' + VERSION, engine, mode: 'static'};
    }
    if (m.op === 'verify' || m.op === 'bench' || m.op === 'memory' || m.op === 'trace')
      throw new UserError('Java kodu tarayıcıda derlenip çalıştırılamadığı için ölçüm yapılamaz; yalnızca statik analiz yapılır.');
    throw new UserError('Java için bu işlem desteklenmiyor: ' + m.op);
  }
  return {dispatch, analyze, tokenize, VERSION};
})();
if (typeof module !== 'undefined') module.exports = StructScopeJava;
