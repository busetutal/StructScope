"""StructScope v2: AST analysis, repeatable experiments and execution traces."""
import ast
import copy
import contextlib
import gc
import io
import json
import platform
import random
import statistics
import sys
import time
from collections import Counter, deque

VERSION = '2.7.0'
_sources = {}


def result(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


def parse_source(src):
    tree = ast.parse(src)
    funcs = [n for n in tree.body if isinstance(n, ast.FunctionDef)]
    if not funcs:
        raise ValueError('En az bir Python fonksiyonu gerekli.')
    fn = funcs[0]
    if fn.decorator_list or fn.args.vararg or fn.args.kwarg or fn.args.kwonlyargs:
        raise ValueError('Dekoratör, *args ve yalnızca anahtar kelimeli parametreler desteklenmiyor.')
    params = [a.arg for a in fn.args.posonlyargs + fn.args.args]
    if not 1 <= len(params) <= 3:
        raise ValueError('İlk fonksiyon 1–3 parametre almalı.')
    allowed = (ast.FunctionDef, ast.ClassDef, ast.Import, ast.ImportFrom)
    if any(not isinstance(n, allowed) and not _is_docstring(n) for n in tree.body):
        raise ValueError('Üst seviyede yalnızca import, sınıf ve fonksiyon tanımları çalıştırılabilir; dosyada doğrudan çalışan komutlar var.')
    if any(isinstance(n, (ast.Global, ast.Nonlocal, ast.Yield, ast.YieldFrom, ast.Await)) for n in ast.walk(fn)):
        raise ValueError('Global/nonlocal durum ve generator fonksiyonlar desteklenmiyor.')
    return tree, fn, params


def _name(node, name):
    return isinstance(node, ast.Name) and node.id == name


def _classic(src, tree, fn, params):
    parents = {c: p for p in ast.walk(fn) for c in ast.iter_child_nodes(p)}
    local_defs = {}
    for n in fn.body:
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name):
            local_defs[n.targets[0].id] = n
    candidates = {}
    for n in ast.walk(fn):
        if isinstance(n, ast.Compare):
            for op, rhs in zip(n.ops, n.comparators):
                if isinstance(op, (ast.In, ast.NotIn)) and isinstance(rhs, ast.Name):
                    candidates.setdefault(('membership', rhs.id), []).append(n)
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and isinstance(n.func.value, ast.Name):
            name = n.func.value.id
            if n.func.attr == 'pop' and len(n.args) == 1 and isinstance(n.args[0], ast.Constant) and type(n.args[0].value) is int and n.args[0].value == 0 and not n.keywords:
                candidates.setdefault(('pop0', name), []).append(n)
            if n.func.attr == 'count' and len(n.args) == 1 and not n.keywords:
                candidates.setdefault(('count', name), []).append(n)
    findings = []
    for (kind, name), hits in candidates.items():
        if name not in params and name not in local_defs:
            continue
        f = dict(id='f' + str(len(findings)), kind=kind, name=name,
                 lineNos=sorted({h.lineno for h in hits}), safe=False,
                 sourceParam=name if name in params else None)
        reason = None
        offset = 1 if isinstance(fn.body[0], ast.Expr) and isinstance(fn.body[0].value, ast.Constant) and isinstance(fn.body[0].value.value, str) else 0
        first = fn.body[offset]
        queue_copy = (kind == 'pop0' and name in params and isinstance(first, ast.Assign)
                      and len(first.targets) == 1 and _name(first.targets[0], name)
                      and isinstance(first.value, ast.Call) and _name(first.value.func, 'list')
                      and len(first.value.args) == 1 and _name(first.value.args[0], name)
                      and not first.value.keywords)
        reserved = {'set', 'Counter', 'deque', 'list', '__sc_prepared'}
        bound = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)} | set(params) | {n.name for n in tree.body if isinstance(n, ast.FunctionDef)}
        if reserved & bound:
            reason = 'Dönüşümde kullanılan yerleşik bir isim yeniden tanımlanmış.'
        if any(isinstance(n, (ast.Lambda, ast.FunctionDef, ast.ClassDef)) and n is not fn for n in ast.walk(fn)):
            reason = 'İç içe fonksiyon/sınıf kapsamı için otomatik dönüşüm yapılmıyor.'
        local_set = kind == 'membership' and name not in params
        assign = local_defs.get(name)
        # q = [] ... q.append(x) ... q.pop(0): a local queue becomes deque()
        local_queue = (kind == 'pop0' and name not in params and assign is not None
                       and isinstance(assign.value, ast.List) and not assign.value.elts)
        if name not in params and not local_set and not local_queue:
            reason = 'Bu sürüm deque/Counter dönüşümünde doğrudan parametreyi destekliyor.'
        if local_set and not (isinstance(assign.value, ast.List) and not assign.value.elts):
            reason = 'Yerel koleksiyon doğrudan boş liste olarak tanımlanmalı.'
        # Reject aliases, unknown calls, reassignment and operations not known to preserve semantics.
        for n in ast.walk(fn):
            if not _name(n, name):
                continue
            p = parents.get(n)
            if isinstance(n.ctx, ast.Store):
                if not ((local_set or local_queue) and p is assign) and not (queue_copy and p is first):
                    reason = 'Koleksiyon yeniden atanıyor; dönüşüm yalnızca öneri olarak sunuluyor.'
                continue
            permitted = False
            if isinstance(p, ast.Compare):
                permitted = any(rhs is n and isinstance(op, (ast.In, ast.NotIn)) for op, rhs in zip(p.ops, p.comparators)) and kind != 'pop0'
            if isinstance(p, ast.Call) and isinstance(p.func, ast.Name) and p.func.id == 'len':
                permitted = True
            if queue_copy and p is first.value:
                permitted = True
            if isinstance(p, (ast.For, ast.comprehension)) and p.iter is n:
                permitted = not local_set and kind != 'pop0'
            if isinstance(p, ast.While) and p.test is n:
                permitted = True
            if local_queue and (isinstance(p, ast.If) and p.test is n or isinstance(p, ast.UnaryOp) and isinstance(p.op, ast.Not)):
                permitted = True
            if isinstance(p, ast.Attribute) and isinstance(parents.get(p), ast.Call):
                call = parents[p]
                if (local_set or local_queue) and p.attr == 'append' and len(call.args) == 1:
                    permitted = True
                elif kind == 'count' and p.attr == 'count' and len(call.args) == 1:
                    permitted = True
                elif kind == 'pop0' and p.attr == 'pop' and call in hits:
                    permitted = True
            if not permitted:
                reason = 'Takma ad, değiştirme, dış çağrı veya sıra/tür bağımlılığı var; otomatik dönüşüm yapılmıyor.'
        if reason:
            f['reason'] = reason
            findings.append(f)
            continue
        used = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)} | set(params)
        prefix = '__sc_value'
        while prefix in used:
            prefix += '_'
        newtree = copy.deepcopy(tree)
        newfn = next(n for n in newtree.body if isinstance(n, ast.FunctionDef))

        class Rewrite(ast.NodeTransformer):
            def visit_Compare(self, n):
                self.generic_visit(n)
                if kind == 'membership' and not local_set:
                    n.comparators = [ast.copy_location(ast.Name(prefix, ast.Load()), r) if _name(r, name) and isinstance(op, (ast.In, ast.NotIn)) else r for op, r in zip(n.ops, n.comparators)]
                return n

            def visit_Call(self, n):
                self.generic_visit(n)
                if isinstance(n.func, ast.Attribute) and _name(n.func.value, name):
                    if local_set and n.func.attr == 'append':
                        n.func.attr = 'add'
                    elif kind == 'pop0' and n.func.attr == 'pop':
                        n.func.attr = 'popleft'
                        n.args = []
                    elif kind == 'count' and n.func.attr == 'count':
                        return ast.copy_location(ast.Subscript(ast.Name(prefix, ast.Load()), n.args[0], ast.Load()), n)
                return n

            def visit_Assign(self, n):
                self.generic_visit(n)
                if local_set and any(_name(t, name) for t in n.targets):
                    n.value = ast.Call(ast.Name('set', ast.Load()), [], [])
                if local_queue and any(_name(t, name) for t in n.targets):
                    n.value = ast.Call(ast.Name('deque', ast.Load()), [], [])
                if queue_copy and n.lineno == first.lineno:
                    n.value.func.id = 'deque'
                return n

        newfn = Rewrite().visit(newfn)
        if queue_copy:
            f.update(prepConstructor='deque', prepDest=name, prepIndex=offset)
        elif not local_set and not local_queue:
            constructor = {'membership': 'set', 'count': 'Counter', 'pop0': 'deque'}[kind]
            dest = name if kind == 'pop0' else prefix
            prep = ast.parse(f'{dest} = {constructor}({name})').body[0]
            idx = 1 if isinstance(newfn.body[0], ast.Expr) and isinstance(newfn.body[0].value, ast.Constant) and isinstance(newfn.body[0].value.value, str) else 0
            newfn.body.insert(idx, prep)
            f.update(prepConstructor=constructor, prepDest=dest, prepIndex=idx)
        needed = 'deque' if kind == 'pop0' else 'Counter' if kind == 'count' else None
        if needed and not any(isinstance(n, ast.ImportFrom) and n.module == 'collections' and any(x.name == needed and x.asname is None for x in n.names) for n in newtree.body):
            # The copied alternative must run on its own, outside StructScope.
            newtree.body.insert(_doc_offset(newtree.body), ast.ImportFrom('collections', [ast.alias(needed)], 0))
        ast.fix_missing_locations(newtree)
        # AST visitor mutates the function object already present in newtree.
        f.update(safe=True, altSrc=ast.unparse(newtree),
                 reason='Yapısal aday. Eşdeğerlik yalnızca çalıştırılan testlerle değerlendirilecek.')
        findings.append(f)
    for f in findings:
        f['inLoop'] = any(_in_loop(n, parents) for (k, nm), hs in candidates.items() if (k, nm) == (f['kind'], f['name']) for n in hs)
    return findings


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

class UserError(Exception):
    """An error meant for the person using the app, with an optional line number."""

    def __init__(self, message, line=None, text=None, hint=None):
        super().__init__(message)
        self.line, self.text, self.hint = line, text, hint

    def as_dict(self):
        return dict(message=str(self), line=self.line, text=self.text, hint=self.hint)


_SYNTAX_TR = [
    ('unterminated triple-quoted string', 'Üç tırnakla başlayan metin kapatılmamış.'),
    ('unterminated string literal', 'Metin kapatılmamış: tırnak işaretinin eşi eksik.'),
    ('unterminated f-string', 'f-string metni kapatılmamış: tırnak işaretinin eşi eksik.'),
    ('was never closed', 'Açılan parantez kapatılmamış.'),
    ('does not match opening parenthesis', 'Parantezler birbiriyle eşleşmiyor.'),
    ('unmatched', 'Fazladan kapanan bir parantez var.'),
    ("expected ':'", 'Satırın sonunda iki nokta (:) eksik.'),
    ('expected an indented block', 'Bu satırdan sonra girintili bir blok bekleniyordu.'),
    ('unexpected indent', 'Beklenmeyen girinti var.'),
    ('unindent does not match', 'Girinti seviyesi üstteki satırlarla uyuşmuyor.'),
    ('inconsistent use of tabs', 'Sekme (Tab) ve boşluk karışık kullanılmış.'),
    ('invalid character', 'Python kodunda kullanılamayan bir karakter var.'),
    ('invalid decimal literal', 'Sayı yazımı geçersiz.'),
    ('unexpected EOF', 'Kod beklenmedik biçimde bitti.'),
    ('invalid syntax', 'Geçersiz söz dizimi.'),
]


def syntax_error(e, src):
    lines = src.splitlines()
    line = e.lineno or None
    text = lines[line - 1] if line and 0 < line <= len(lines) else (e.text or '').rstrip('\n')
    msg = next((tr for key, tr in _SYNTAX_TR if key in (e.msg or '')), 'Python söz dizimi hatası.')
    hint = None
    last = len(lines)
    while last and not lines[last - 1].strip():
        last -= 1
    if line and line >= last and any(k in (e.msg or '') for k in ('unterminated', 'never closed', 'EOF', 'expected an indented')):
        hint = 'Hata son satırda. Kod yarıda kesilmiş olabilir; tamamını yapıştırdığından emin ol.'
    return UserError(f'Satır {line}: {msg}' if line else msg, line=line, text=text, hint=hint)


def _is_docstring(n):
    return isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str)


def _doc_offset(body):
    return 1 if body and _is_docstring(body[0]) else 0


def _parents(root):
    return {c: p for p in ast.walk(root) for c in ast.iter_child_nodes(p)}


def _in_loop(node, parents):
    p = parents.get(node)
    while p is not None:
        if isinstance(p, (ast.For, ast.While, ast.comprehension, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            return True
        if isinstance(p, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)):
            return False
        p = parents.get(p)
    return False


def _fresh(tree, base):
    used = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)} | {a.arg for a in ast.walk(tree) if isinstance(a, ast.arg)}
    while base in used:
        base += '_'
    return base


def _bound_names(tree):
    names = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)}
    names |= {a.arg for a in ast.walk(tree) if isinstance(a, ast.arg)}
    names |= {n.name for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.ClassDef))}
    for n in ast.walk(tree):
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            for a in n.names:
                if not (isinstance(n, ast.Import) and a.asname is None):
                    names.add(a.asname or a.name)
    return names


def _ensure_import(tree, module):
    if any(isinstance(n, ast.Import) and any(a.name == module and a.asname is None for a in n.names) for n in tree.body):
        return
    tree.body.insert(_doc_offset(tree.body), ast.Import([ast.alias(module)]))


def _stmt_lists(root):
    for node in ast.walk(root):
        for field in ('body', 'orelse', 'finalbody'):
            seq = getattr(node, field, None)
            if isinstance(seq, list) and seq and isinstance(seq[0], ast.stmt):
                yield seq
        if isinstance(node, ast.Try):
            for h in node.handlers:
                yield h.body


def _method_call(node, attr, nargs=None):
    """Return the receiver of `<receiver>.attr(...)` when node is such a call."""
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == attr and not node.keywords:
        if nargs is None or len(node.args) == nargs:
            return node.func.value
    return None


def _target_key(node):
    """A comparable text for simple targets such as `a` or `self.items`."""
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
        return node.value.id + '.' + node.attr
    return None


def _has_call(node):
    return any(isinstance(n, (ast.Call, ast.Await, ast.Yield, ast.NamedExpr)) for n in ast.walk(node))


def _finding(kind, name, nodes, safe=False, **extra):
    f = dict(kind=kind, name=name, lineNos=sorted({n.lineno for n in nodes}), safe=safe, sourceParam=None)
    f.update(extra)
    return f


def _accept(f, tree):
    ast.fix_missing_locations(tree)
    f.update(safe=True, altSrc=ast.unparse(tree),
             reason='Yapısal aday. Eşdeğerlik yalnızca çalıştırılan testlerle değerlendirilecek.')
    return f


def _fn_in(tree, name):
    return next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == name)


# ---------------------------------------------------------------------------
# New transformation families (run mode)
# ---------------------------------------------------------------------------

def _insort_pairs(fn):
    for seq in _stmt_lists(fn):
        for i in range(len(seq) - 1):
            a, b = seq[i], seq[i + 1]
            if not (isinstance(a, ast.Expr) and isinstance(b, ast.Expr)):
                continue
            recv = _method_call(a.value, 'append', 1)
            recv2 = _method_call(b.value, 'sort', 0)
            if isinstance(recv, ast.Name) and isinstance(recv2, ast.Name) and recv.id == recv2.id:
                yield seq, i, recv.id


def find_insort(tree, fn, params):
    out = []
    parents = _parents(fn)
    pairs = list(_insort_pairs(fn))
    for name in sorted({p[2] for p in pairs}):
        hits = [seq[i] for seq, i, n in pairs if n == name]
        f = _finding('insort', name, hits, inLoop=any(_in_loop(h, parents) for h in hits),
                     sourceParam=name if name in params else None)
        if 'bisect' in _bound_names(tree):
            f['reason'] = '`bisect` adı kodda başka bir şey için kullanılıyor.'
            out.append(f)
            continue
        new = copy.deepcopy(tree)
        newfn = _fn_in(new, fn.name)
        for seq, i, n in sorted(_insort_pairs(newfn), key=lambda t: -t[1]):
            if n != name:
                continue
            item = seq[i].value.args[0]
            seq[i] = ast.copy_location(ast.Expr(ast.parse(f'bisect.insort({name}, __x)', mode='eval').body), seq[i])
            seq[i].value.args[1] = item
            del seq[i + 1]
        _ensure_import(new, 'bisect')
        out.append(_accept(f, new))
    return out


def _minremove_pairs(fn):
    for seq in _stmt_lists(fn):
        for i in range(len(seq) - 1):
            a, b = seq[i], seq[i + 1]
            if not (isinstance(a, ast.Assign) and len(a.targets) == 1 and isinstance(a.targets[0], ast.Name)):
                continue
            v = a.value
            if not (isinstance(v, ast.Call) and _name(v.func, 'min') and len(v.args) == 1 and not v.keywords and isinstance(v.args[0], ast.Name)):
                continue
            if not isinstance(b, ast.Expr):
                continue
            recv = _method_call(b.value, 'remove', 1)
            if _name(recv, v.args[0].id) and _name(b.value.args[0], a.targets[0].id):
                yield seq, i, v.args[0].id


def find_heap(tree, fn, params):
    out = []
    parents = _parents(fn)
    pairs = list(_minremove_pairs(fn))
    for name in sorted({p[2] for p in pairs}):
        hits = [seq[i] for seq, i, n in pairs if n == name]
        f = _finding('heap', name, hits, inLoop=any(_in_loop(h, parents) for h in hits),
                     sourceParam=name if name in params else None)
        pair_nodes = set()
        for seq, i, n in pairs:
            if n == name:
                pair_nodes.add(seq[i].value)
                pair_nodes.add(seq[i + 1].value.func)
        off = _doc_offset(fn.body)
        define = None
        reason = None
        first = fn.body[off] if len(fn.body) > off else None
        param_copy = (name in params and isinstance(first, ast.Assign) and len(first.targets) == 1 and _name(first.targets[0], name)
                      and isinstance(first.value, ast.Call) and isinstance(first.value.func, ast.Name) and first.value.func.id in ('list', 'sorted')
                      and len(first.value.args) == 1 and _name(first.value.args[0], name) and not first.value.keywords)
        if param_copy:
            define = first
        if 'heapq' in _bound_names(tree):
            reason = '`heapq` adı kodda başka bir şey için kullanılıyor.'
        for n in ast.walk(fn):
            if not _name(n, name):
                continue
            p = parents.get(n)
            if param_copy and (p is first or p is first.value):
                continue
            if isinstance(n.ctx, ast.Store):
                stmt = p
                if (define is None and name not in params and isinstance(stmt, ast.Assign) and stmt in fn.body
                        and len(stmt.targets) == 1 and (isinstance(stmt.value, (ast.List, ast.ListComp))
                        or (isinstance(stmt.value, ast.Call) and isinstance(stmt.value.func, ast.Name) and stmt.value.func.id in ('list', 'sorted')))):
                    define = stmt
                    continue
                reason = 'Liste yeniden atanıyor; yığın (heap) dönüşümü güvenli değil.'
                continue
            ok = False
            if p in pair_nodes:
                ok = True
            elif isinstance(p, ast.Call) and _name(p.func, 'len'):
                ok = True
            elif isinstance(p, (ast.While, ast.If)) and p.test is n:
                ok = True
            elif isinstance(p, ast.UnaryOp) and isinstance(p.op, ast.Not) and isinstance(parents.get(p), (ast.While, ast.If)):
                ok = True
            elif isinstance(p, ast.Attribute) and p.attr == 'append' and isinstance(parents.get(p), ast.Call) and len(parents[p].args) == 1:
                ok = True
            if not ok:
                reason = 'Liste sırası veya içeriği başka bir yerde kullanılıyor; yığın düzeni farklı olacağından otomatik dönüşüm yapılmıyor.'
        if name not in params and define is None and reason is None:
            reason = 'Liste fonksiyonun başında tanımlanmalı (ör. `q = list(a)`).'
        if reason:
            f['reason'] = reason
            out.append(f)
            continue
        new = copy.deepcopy(tree)
        newfn = _fn_in(new, fn.name)
        for seq, i, n in sorted(_minremove_pairs(newfn), key=lambda t: -t[1]):
            if n == name:
                seq[i].value = ast.parse(f'heapq.heappop({name})', mode='eval').body
                del seq[i + 1]

        class Push(ast.NodeTransformer):
            def visit_Call(self, c):
                self.generic_visit(c)
                if _name(_method_call(c, 'append', 1), name):
                    call = ast.parse(f'heapq.heappush({name}, __x)', mode='eval').body
                    call.args[1] = c.args[0]
                    return ast.copy_location(call, c)
                return c
        Push().visit(newfn)
        heapify = ast.parse(f'heapq.heapify({name})').body[0]
        if define is None:
            newfn.body.insert(_doc_offset(newfn.body), heapify)
        else:
            idx = fn.body.index(define)
            newfn.body.insert(idx + 1, heapify)
        _ensure_import(new, 'heapq')
        out.append(_accept(f, new))
    return out


def find_index(tree, fn, params):
    out = []
    parents = _parents(fn)
    calls = {}
    for n in ast.walk(fn):
        recv = _method_call(n, 'index', 1)
        if isinstance(recv, ast.Name):
            calls.setdefault(recv.id, []).append(n)
    for name, hits in sorted(calls.items()):
        f = _finding('index', name, hits, inLoop=any(_in_loop(h, parents) for h in hits),
                     sourceParam=name if name in params else None)
        if not f['inLoop']:
            continue
        reason = None
        if name not in params:
            reason = 'Bu sürüm yalnızca parametre olarak gelen listede konum sözlüğü kuruyor.'
        for h in hits:
            if _has_call(h.args[0]):
                reason = 'Aranan değer bir fonksiyon çağrısı içeriyor; iki kez çalışmaması için otomatik dönüşüm yapılmıyor.'
        for n in ast.walk(fn):
            if not _name(n, name):
                continue
            p = parents.get(n)
            if isinstance(n.ctx, ast.Store):
                reason = 'Liste yeniden atanıyor; konum sözlüğü güncel kalmaz.'
                continue
            ok = (isinstance(p, ast.Attribute) and p.attr == 'index' and parents.get(p) in hits)
            ok = ok or (isinstance(p, ast.Call) and _name(p.func, 'len'))
            ok = ok or (isinstance(p, ast.Compare) and any(r is n and isinstance(o, (ast.In, ast.NotIn)) for o, r in zip(p.ops, p.comparators)))
            ok = ok or (isinstance(p, (ast.For, ast.comprehension)) and p.iter is n)
            ok = ok or (isinstance(p, ast.Subscript) and p.value is n and isinstance(p.ctx, ast.Load))
            if not ok:
                reason = 'Liste değiştiriliyor veya başka bir fonksiyona veriliyor; konum sözlüğü güncel kalmayabilir.'
        if reason:
            f['reason'] = reason
            out.append(f)
            continue
        new = copy.deepcopy(tree)
        newfn = _fn_in(new, fn.name)
        pos = _fresh(new, '__sc_pos')
        i_, v_ = _fresh(new, '__sc_i'), _fresh(new, '__sc_v')

        class Lookup(ast.NodeTransformer):
            def visit_Call(self, c):
                self.generic_visit(c)
                if _name(_method_call(c, 'index', 1), name):
                    k = c.args[0]
                    expr = ast.IfExp(
                        test=ast.Compare(copy.deepcopy(k), [ast.In()], [ast.Name(pos, ast.Load())]),
                        body=ast.Subscript(ast.Name(pos, ast.Load()), copy.deepcopy(k), ast.Load()),
                        orelse=ast.Call(ast.Attribute(ast.Name(name, ast.Load()), 'index', ast.Load()), [copy.deepcopy(k)], []))
                    return ast.copy_location(expr, c)
                return c
        Lookup().visit(newfn)
        prep = ast.parse(f'{pos} = {{}}\nfor {i_}, {v_} in enumerate({name}):\n    {pos}.setdefault({v_}, {i_})').body
        idx = _doc_offset(newfn.body)
        newfn.body[idx:idx] = prep
        out.append(_accept(f, new))
    return out


def find_slots(tree, fn, params):
    out = []
    classes = [n for n in tree.body if isinstance(n, ast.ClassDef)]
    used_calls = {n.func.id for n in ast.walk(fn) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
    for cls in classes:
        if cls.name not in used_calls:
            continue
        hits = [n for n in ast.walk(fn) if isinstance(n, ast.Call) and _name(n.func, cls.name)]
        f = _finding('slots', cls.name, hits, inLoop=any(_in_loop(h, _parents(fn)) for h in hits), className=cls.name)
        reason = None
        attrs = []
        if cls.decorator_list or cls.keywords or any(not _name(b, 'object') for b in cls.bases):
            reason = 'Sınıf kalıtım, dekoratör veya metasınıf kullanıyor; __slots__ otomatik eklenmiyor.'
        for item in cls.body:
            if _is_docstring(item) or isinstance(item, ast.Pass):
                continue
            if not isinstance(item, ast.FunctionDef) or item.decorator_list:
                reason = 'Sınıf gövdesinde sınıf değişkeni veya dekoratörlü metot var; __slots__ otomatik eklenmiyor.'
                continue
            if not item.args.args:
                continue
            me = item.args.args[0].arg
            for n in ast.walk(item):
                if isinstance(n, ast.Attribute) and isinstance(n.ctx, (ast.Store, ast.Del)) and _name(n.value, me) and n.attr not in attrs:
                    attrs.append(n.attr)
        if not attrs and not reason:
            reason = 'Sınıfta self üzerinde tanımlanan bir alan bulunamadı.'
        own = {id(n) for n in ast.walk(cls)}
        for n in ast.walk(tree):
            if isinstance(n, ast.Attribute) and n.attr in ('__dict__', '__slots__', '__weakref__'):
                reason = 'Kod __dict__/__slots__/__weakref__ kullanıyor; __slots__ davranışı değiştirebilir.'
            if isinstance(n, ast.Name) and n.id in ('vars', 'setattr', 'delattr'):
                reason = 'Kod nesnelere dinamik alan ekleyebilir (vars/setattr); __slots__ otomatik eklenmiyor.'
            if isinstance(n, ast.Attribute) and isinstance(n.ctx, ast.Store) and id(n) not in own and n.attr not in attrs:
                reason = f'Sınıf dışında `{n.attr}` alanı atanıyor; __slots__ ile bu alan eklenemez.'
            if isinstance(n, ast.ClassDef) and any(_name(b, cls.name) for b in n.bases):
                reason = 'Bu sınıftan türeyen başka bir sınıf var.'
        f['attrs'] = attrs
        if reason:
            f['reason'] = reason
            out.append(f)
            continue
        new = copy.deepcopy(tree)
        ncls = next(n for n in new.body if isinstance(n, ast.ClassDef) and n.name == cls.name)
        slot = ast.parse('__slots__ = (' + ''.join(repr(a) + ', ' for a in attrs) + ')').body[0]
        ncls.body.insert(_doc_offset(ncls.body), slot)
        out.append(_accept(f, new))
    return out


_NUMERIC_OPS = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.FloorDiv, ast.Mod)


def _numeric_expr(node, var):
    if isinstance(node, ast.Name):
        return node.id == var
    if isinstance(node, ast.Constant):
        return type(node.value) in (int, float)
    if isinstance(node, ast.BinOp):
        return isinstance(node.op, _NUMERIC_OPS) and _numeric_expr(node.left, var) and _numeric_expr(node.right, var)
    if isinstance(node, ast.UnaryOp):
        return isinstance(node.op, (ast.USub, ast.UAdd)) and _numeric_expr(node.operand, var)
    return False


def _vector_text(expr, var, arr):
    e = copy.deepcopy(expr)
    for n in ast.walk(e):
        if isinstance(n, ast.Name) and n.id == var:
            n.id = arr
    return ast.unparse(e)


def find_numpy(root, label=None):
    """Advisory only: numeric loops that numpy could vectorise. Never transformed automatically."""
    out = []
    for n in ast.walk(root):
        hint = None
        if (isinstance(n, ast.For) and isinstance(n.target, ast.Name) and len(n.body) == 1 and not n.orelse
                and isinstance(n.body[0], ast.AugAssign) and isinstance(n.body[0].op, (ast.Add, ast.Sub))
                and isinstance(n.body[0].target, ast.Name) and _target_key(n.iter)):
            body = n.body[0]
            if _numeric_expr(body.value, n.target.id) and not _name(body.value, n.target.id):
                src = _target_key(n.iter)
                op = '+=' if isinstance(body.op, ast.Add) else '-='
                hint = f'import numpy as np\narr = np.asarray({src})\n{body.target.id} {op} ({_vector_text(body.value, n.target.id, "arr")}).sum().item()'
                name = src
        elif (isinstance(n, ast.ListComp) and len(n.generators) == 1 and not n.generators[0].ifs
              and isinstance(n.generators[0].target, ast.Name) and _target_key(n.generators[0].iter)
              and _numeric_expr(n.elt, n.generators[0].target.id) and not _name(n.elt, n.generators[0].target.id)):
            src = _target_key(n.generators[0].iter)
            hint = f'import numpy as np\narr = np.asarray({src})\nsonuc = ({_vector_text(n.elt, n.generators[0].target.id, "arr")}).tolist()'
            name = src
        if hint:
            out.append(_finding('numpy', name, [n], hint=hint, where=label,
                                reason='numpy önerisi otomatik uygulanmaz: numpy sayı türleri (int64/float64), büyük tamsayılarda taşma ve kayan nokta toplama sırası Python sonucundan farklı olabilir. Büyük sayısal dizilerde dene ve sonucu kendin karşılaştır.'))
    return out


# ---------------------------------------------------------------------------
# Algorithm patterns (advisory, never transformed automatically)
# ---------------------------------------------------------------------------

def _loop_key(loop):
    """The sequence a for-loop walks over: `for x in a`, `for i in range(len(a))`, `range(i + 1, len(a))`."""
    it = loop.iter
    if isinstance(it, ast.Call) and _name(it.func, 'enumerate') and it.args:
        it = it.args[0]
    key = _target_key(it)
    if key:
        return key
    if isinstance(it, ast.Call) and _name(it.func, 'range') and it.args:
        last = it.args[-1] if len(it.args) <= 2 else it.args[1]
        if isinstance(last, ast.Call) and _name(last.func, 'len') and len(last.args) == 1:
            return _target_key(last.args[0])
    return None


def _mutated_in(body_nodes, key):
    for n in body_nodes:
        if isinstance(n, (ast.Name, ast.Attribute)) and _target_key(n) == key and isinstance(getattr(n, 'ctx', None), (ast.Store, ast.Del)):
            return True
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and _target_key(n.func.value) == key and n.func.attr in (
                'append', 'extend', 'insert', 'remove', 'pop', 'clear', 'sort', 'reverse', 'add', 'discard', 'update', 'popleft', 'appendleft'):
            return True
        if isinstance(n, ast.Subscript) and _target_key(n.value) == key and isinstance(n.ctx, (ast.Store, ast.Del)):
            return True
    return False


def _advice(kind, name, node, where, before, after, lines_extra=None, **extra):
    f = dict(kind=kind, name=name, where=where, lineNos=[node.lineno] + (lines_extra or []), safe=False, static=True,
             inLoop=True, sourceParam=None, examples=[dict(line=node.lineno, before=before, after=after)],
             reason='Algoritma önerisi: otomatik uygulanmaz ve doğrulanmaz.')
    f.update(extra)
    return f


def find_algorithms(scope, src, where):
    lines = src.splitlines()
    line = lambda n: lines[n.lineno - 1].strip() if n.lineno <= len(lines) else ''
    out, seen = [], set()
    for outer in [n for n in _own_nodes(scope) if isinstance(n, ast.For)]:
        okey = _loop_key(outer)
        body = [x for b in outer.body for x in ast.walk(b)]
        # 1) Nested loops over the same sequence: O(n²) pair search.
        for inner in [n for n in body if isinstance(n, ast.For)]:
            if okey and _loop_key(inner) == okey and ('pair', okey, outer.lineno) not in seen:
                seen.add(('pair', okey, outer.lineno))
                tests = [c for c in ast.walk(inner) if isinstance(c, ast.Compare) and len(c.ops) == 1 and isinstance(c.ops[0], ast.Eq)]
                summ = any(isinstance(t.left, ast.BinOp) and isinstance(t.left.op, ast.Add) or
                           any(isinstance(r, ast.BinOp) and isinstance(r.op, ast.Add) for r in t.comparators) for t in tests)
                if summ:
                    t = next(t for t in tests if isinstance(t.left, ast.BinOp) or isinstance(t.comparators[0], ast.BinOp))
                    other = t.comparators[0] if isinstance(t.left, ast.BinOp) and isinstance(t.left.op, ast.Add) else t.left
                    goal = ast.unparse(other) if not isinstance(other, ast.BinOp) else 'hedef'
                    variant, after = 'sum', '\n'.join([
                        'gorulen = {}',
                        f'for i, eleman in enumerate({okey}):',
                        f'    if {goal} - eleman in gorulen:',
                        f'        ...  # çift bulundu: gorulen[{goal} - eleman], i',
                        '    gorulen.setdefault(eleman, i)'])
                elif tests:
                    variant, after = 'equal', '\n'.join([
                        'gorulen = set()',
                        f'for eleman in {okey}:',
                        '    if eleman in gorulen:',
                        '        ...  # tekrar bulundu',
                        '    gorulen.add(eleman)'])
                else:
                    variant, after = 'generic', '\n'.join([
                        '# Her çifti denemek yerine:',
                        '# - eşitlik/toplam aranıyorsa: sözlük veya küme ile tek geçiş',
                        f'# - sıra/uzaklık aranıyorsa: {okey} bir kez sıralanıp iki işaretçi'])
                out.append(_advice('nestedpair', okey, outer, where, line(outer) + ' / ' + line(inner), after,
                                   [inner.lineno], variant=variant))
        loop_nodes = body + [x for x in ast.walk(outer.iter)] + [x for x in ast.walk(outer.target)]
        for n in body:
            if not isinstance(n, ast.Call):
                continue
            # 2) Sorting inside a loop.
            sort_key = None
            if _name(n.func, 'sorted') and n.args:
                sort_key = _target_key(n.args[0])
            elif isinstance(n.func, ast.Attribute) and n.func.attr == 'sort' and not n.args:
                sort_key = _target_key(n.func.value)
                p = next((seq for seq in _stmt_lists(outer) for i, st in enumerate(seq)
                          if isinstance(st, ast.Expr) and st.value is n and i > 0 and isinstance(seq[i - 1], ast.Expr)
                          and _target_key(_method_call(seq[i - 1].value, 'append', 1)) == sort_key), None)
                if p is not None:
                    continue  # append + sort is reported as bisect.insort
            if sort_key and ('sort', sort_key, n.lineno) not in seen and not _mutated_in([x for x in loop_nodes if x is not n], sort_key):
                seen.add(('sort', sort_key, n.lineno))
                out.append(_advice('sortinloop', sort_key, n, where, line(n), '\n'.join([
                    '# Veri döngüde değişmiyorsa sıralamayı döngüden önce bir kez yap:',
                    f'{sort_key.replace(".", "_")}_sirali = sorted({sort_key})',
                    '# Değişiyorsa: en küçük/en büyük için heapq, sıralı ekleme için bisect.insort'])))
                continue
            # 3) min/max/sum of an unchanged collection recomputed every iteration.
            if isinstance(n.func, ast.Name) and n.func.id in ('min', 'max', 'sum') and len(n.args) == 1 and not n.keywords:
                key = _target_key(n.args[0])
                if key and not _mutated_in(loop_nodes, key) and ('agg', key, n.func.id, n.lineno) not in seen:
                    seen.add(('agg', key, n.func.id, n.lineno))
                    var = {'min': 'en_kucuk', 'max': 'en_buyuk', 'sum': 'toplam'}[n.func.id]
                    out.append(_advice('aggloop', key, n, where, line(n), '\n'.join([
                        f'{var} = {n.func.id}({key})  # döngüden önce bir kez',
                        f'... {var} ...  # döngünün içinde']), func=n.func.id))
    # 3b) The same inside comprehensions: [x / max(a) for x in a]
    for comp in [n for n in _own_nodes(scope) if isinstance(n, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp))]:
        parts = [comp.key, comp.value] if isinstance(comp, ast.DictComp) else [comp.elt]
        parts += [c for g in comp.generators for c in g.ifs + [g.target]]
        nodes = [x for p in parts for x in ast.walk(p)]
        for n in nodes:
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in ('min', 'max', 'sum') and len(n.args) == 1 and not n.keywords:
                key = _target_key(n.args[0])
                if key and not _mutated_in(nodes, key) and ('agg', key, n.func.id, n.lineno) not in seen:
                    seen.add(('agg', key, n.func.id, n.lineno))
                    var = {'min': 'en_kucuk', 'max': 'en_buyuk', 'sum': 'toplam'}[n.func.id]
                    out.append(_advice('aggloop', key, n, where, line(n), '\n'.join([
                        f'{var} = {n.func.id}({key})  # ifadeden önce bir kez',
                        f'... {var} ...  # liste üreteci içinde']), func=n.func.id))
    return out


# ---------------------------------------------------------------------------
# Static mode: suggestions for real-world code that cannot be executed here
# ---------------------------------------------------------------------------

_BLOCKING = {'input': '`input()` kullanıcıdan girdi bekliyor',
             'open': '`open()` dosya sistemine erişiyor',
             'exit': '`exit()` programı sonlandırıyor', 'quit': '`quit()` programı sonlandırıyor'}


def blocking_calls(tree):
    found = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in _BLOCKING and _BLOCKING[n.func.id] not in found:
            found.append(_BLOCKING[n.func.id])
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and _name(n.func.value, 'time') and n.func.attr == 'sleep':
            found.append('`time.sleep()` bekleme yapıyor')
    return found


def _known_fast(tree):
    """Targets assigned a set/dict somewhere; membership on them is already fast."""
    fast = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.Assign, ast.AnnAssign)):
            targets = n.targets if isinstance(n, ast.Assign) else [n.target]
            pairs = [(t, n.value) for t in targets]
            # a, b = [], set()  →  pair each target with its own value
            pairs = [(ta, va) for t, v in pairs for ta, va in (
                zip(t.elts, v.elts) if isinstance(t, ast.Tuple) and isinstance(v, ast.Tuple) and len(t.elts) == len(v.elts) else [(t, v)])]
            for t, v in pairs:
                is_fast = isinstance(v, (ast.Set, ast.Dict, ast.SetComp, ast.DictComp)) or (
                    isinstance(v, ast.Call) and isinstance(v.func, ast.Name) and v.func.id in ('set', 'frozenset', 'dict', 'Counter', 'defaultdict', 'range'))
                if _target_key(t) and is_fast:
                    fast.add(_target_key(t))
    return fast


# --- Precision for static membership findings -------------------------------
# Scanning 50 popular open-source projects showed that most "x in y inside a loop"
# hits were not list searches: substring checks on strings ("\n" in line), and
# small constant collections (OPENING_BRACKETS, a tuple literal). These never grow
# with the input, so a set would not help. The helpers below recognise them.

_STR_METHODS = {'strip', 'lstrip', 'rstrip', 'lower', 'upper', 'casefold', 'title', 'capitalize', 'replace',
                'format', 'join', 'decode', 'encode', 'removeprefix', 'removesuffix', 'expandtabs', 'zfill',
                'ljust', 'rjust', 'center', 'translate', 'swapcase', 'read', 'readline', 'getvalue'}
_STR_TYPES = {'str', 'bytes', 'bytearray', 'AnyStr', 'Text'}
_FAST_TYPES = {'set', 'frozenset', 'dict', 'Set', 'FrozenSet', 'Dict', 'Mapping', 'MutableMapping', 'AbstractSet',
               'MutableSet', 'Counter', 'defaultdict', 'OrderedDict', 'ChainMap', 'range', 'KeysView', 'ItemsView'}
_MUTATORS = {'append', 'extend', 'insert', '__iadd__'}


def _is_constant_name(key):
    """BÜYÜK_HARF names (or self.BÜYÜK_HARF) are constants by convention: they do not grow with the input."""
    last = key.rsplit('.', 1)[-1]
    return any(c.isalpha() for c in last) and last.upper() == last and not last.startswith('__')


def _annotation_root(ann):
    """'set' for `set[str]`, 'str' for `str | None`, 'Dict' for `typing.Dict[...]`."""
    if ann is None:
        return set()
    if isinstance(ann, ast.Constant) and isinstance(ann.value, str):
        try:
            ann = ast.parse(ann.value, mode='eval').body
        except SyntaxError:
            return set()
    if isinstance(ann, ast.BinOp) and isinstance(ann.op, ast.BitOr):
        return _annotation_root(ann.left) | _annotation_root(ann.right)
    if isinstance(ann, ast.Subscript):
        base = ann.value
        name = base.attr if isinstance(base, ast.Attribute) else getattr(base, 'id', None)
        if name in ('Optional', 'Union'):
            inner = ann.slice.elts if isinstance(ann.slice, ast.Tuple) else [ann.slice]
            return set().union(*(_annotation_root(e) for e in inner))
        return {name} if name else set()
    if isinstance(ann, ast.Attribute):
        return {ann.attr}
    if isinstance(ann, ast.Name):
        return {ann.id}
    return set()


def _value_kind(v):
    """'str', 'fixed' (literal tuple/list of constants) or None for an assigned value."""
    if isinstance(v, ast.JoinedStr) or (isinstance(v, ast.Constant) and isinstance(v.value, (str, bytes))):
        return 'str'
    if isinstance(v, ast.Call):
        f = v.func
        if isinstance(f, ast.Name) and f.id in ('str', 'bytes', 'repr', 'chr', 'hex', 'oct', 'bin', 'ascii'):
            return 'str'
        if isinstance(f, ast.Attribute) and f.attr in _STR_METHODS:
            return 'str'
    if isinstance(v, ast.BinOp) and isinstance(v.op, (ast.Add, ast.Mod)) and (
            _value_kind(v.left) == 'str' or _value_kind(v.right) == 'str'):
        return 'str'
    if isinstance(v, ast.Subscript) and _value_kind(v.value) == 'str':
        return 'str'
    if isinstance(v, (ast.Tuple, ast.List)) and all(isinstance(e, ast.Constant) for e in v.elts):
        return 'fixed'
    return None


_LIST_TYPES = {'list', 'List', 'Sequence', 'MutableSequence', 'deque'}
_LIST_CALLS = {'list', 'sorted'}


def _is_list_value(v):
    return isinstance(v, (ast.List, ast.ListComp)) or (
        isinstance(v, ast.Call) and isinstance(v.func, ast.Name) and v.func.id in _LIST_CALLS) or (
        isinstance(v, ast.BinOp) and isinstance(v.op, ast.Add) and (_is_list_value(v.left) or _is_list_value(v.right)))


def _list_attrs(tree):
    """`self.x` style targets bound to a list anywhere in the file (e.g. in __init__)."""
    out = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.Assign, ast.AnnAssign)) and n.value is not None:
            targets = n.targets if isinstance(n, ast.Assign) else [n.target]
            ann = _annotation_root(n.annotation) if isinstance(n, ast.AnnAssign) else set()
            if _is_list_value(n.value) or ann & _LIST_TYPES:
                out |= {_target_key(t) for t in targets if isinstance(t, ast.Attribute) and _target_key(t)}
    return out


def _scope_types(scope, nodes, module_fixed):
    """Names in this scope that hold strings, or never-growing literal collections, or sets/dicts by annotation.

    Also collects names with list evidence (bound to a list, or annotated as one): a membership
    test on those is a certain O(n) list search, the rest are only possible ones."""
    strings, fixed, fast, grown, lists = set(), set(module_fixed), set(), set(), set()
    args = getattr(scope, 'args', None)
    if args is not None:
        for a in args.posonlyargs + args.args + args.kwonlyargs:
            roots = _annotation_root(a.annotation)
            if roots and roots <= _STR_TYPES | {'None'}:
                strings.add(a.arg)
            elif roots & _LIST_TYPES:
                lists.add(a.arg)
            elif roots & _FAST_TYPES:
                fast.add(a.arg)
    for n in nodes:
        if isinstance(n, (ast.Assign, ast.AnnAssign)):
            targets = n.targets if isinstance(n, ast.Assign) else [n.target]
            kind = _value_kind(n.value) if n.value is not None else None
            if isinstance(n, ast.AnnAssign):
                roots = _annotation_root(n.annotation)
                if roots and roots <= _STR_TYPES | {'None'}:
                    kind = 'str'
                elif roots & _LIST_TYPES:
                    lists |= {_target_key(t) for t in targets if _target_key(t)}
                elif roots & _FAST_TYPES:
                    fast |= {_target_key(t) for t in targets if _target_key(t)}
            if n.value is not None and _is_list_value(n.value):
                lists |= {_target_key(t) for t in targets if _target_key(t)}
            for t in targets:
                key = _target_key(t)
                if key and kind == 'str':
                    strings.add(key)
                elif key and kind == 'fixed':
                    fixed.add(key)
        elif isinstance(n, ast.AugAssign) and _target_key(n.target):
            grown.add(_target_key(n.target))
        elif isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr in _MUTATORS and _target_key(n.func.value):
            grown.add(_target_key(n.func.value))
    return strings, fixed - grown, fast, lists


def _module_fixed(tree):
    """Module-level names bound to a literal tuple/list of constants (e.g. KEYWORDS = ('if', 'else'))."""
    out = set()
    for n in tree.body:
        if isinstance(n, ast.Assign) and _value_kind(n.value) == 'fixed':
            out |= {t.id for t in n.targets if isinstance(t, ast.Name)}
    return out


def _string_method_call(call, recv, types):
    """`text.count("\\n")`, `line.index(":")`: str methods, not list scans."""
    if recv in types[0]:
        return True
    arg = call.args[0] if call.args else None
    return isinstance(arg, ast.Constant) and isinstance(arg.value, (str, bytes)) and not (
        isinstance(arg.value, str) and arg.value.isidentifier()) and recv not in types[3]


def _not_a_list_search(compare, rhs_key, types):
    """True when `x in rhs` inside a loop is almost surely not a growing list search."""
    strings, fixed, fast = types[:3]
    left = compare.left
    if isinstance(left, ast.Constant) and isinstance(left.value, (str, bytes)):
        text = left.value.decode('latin-1') if isinstance(left.value, bytes) else left.value
        if not text.isidentifier():  # "\n" in line, ':' in name, '://' in url: substring checks
            return True
    return rhs_key in strings or rhs_key in fixed or rhs_key in fast or _is_constant_name(rhs_key)



def _scopes(tree):
    yield '<modül>', tree
    for n in ast.walk(tree):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
            yield n.name, n


def _own_nodes(scope):
    """Nodes of this scope, excluding nested function bodies."""
    stack = list(ast.iter_child_nodes(scope))
    while stack:
        n = stack.pop()
        yield n
        if not isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)):
            stack.extend(ast.iter_child_nodes(n))
        elif isinstance(n, ast.ClassDef):
            stack.extend(c for c in n.body if not isinstance(c, (ast.FunctionDef, ast.AsyncFunctionDef)))


def static_scan(tree, src):
    lines = src.splitlines()
    fast = _known_fast(tree)
    parents = _parents(tree)
    found = {}

    def add(kind, name, node, where, before, after):
        key = (kind, name, where)
        f = found.get(key)
        if f is None:
            f = found[key] = dict(kind=kind, name=name, where=where, lineNos=[], safe=False, static=True, inLoop=_in_loop(node, parents),
                                  sourceParam=None, examples=[],
                                  reason='Statik öneri: kod bu modda çalıştırılmadı, davranış ve hız ölçülmedi.')
        if node.lineno not in f['lineNos']:
            f['lineNos'].append(node.lineno)
            if len(f['examples']) < 3:
                f['examples'].append(dict(line=node.lineno, before=before, after=after))

    module_fixed = _module_fixed(tree)
    list_attrs = _list_attrs(tree)
    for where, scope in _scopes(tree):
        nodes = list(_own_nodes(scope))
        types = _scope_types(scope, nodes, module_fixed)
        strings = set()
        for n in nodes:
            if isinstance(n, ast.Assign) and isinstance(n.value, (ast.Constant, ast.JoinedStr)) and (
                    isinstance(n.value, ast.JoinedStr) or isinstance(n.value.value, str)):
                strings |= {t.id for t in n.targets if isinstance(t, ast.Name)}
        for n in nodes:
            line = lines[n.lineno - 1].strip() if getattr(n, 'lineno', None) and n.lineno <= len(lines) else ''
            loop = _in_loop(n, parents)
            if isinstance(n, ast.Compare) and loop:
                for op, rhs in zip(n.ops, n.comparators):
                    key = _target_key(rhs)
                    if isinstance(op, (ast.In, ast.NotIn)) and key and key not in fast and not _not_a_list_search(n, key, types):
                        add('membership', key, n, where, line, f'{_fresh(tree, "kume")} = set({key})  # döngüden önce bir kez\n... x in {_fresh(tree, "kume")} ...')
                        found[('membership', key, where)]['confidence'] = 'kesin' if key in types[3] or key in list_attrs else 'olasi'
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute):
                recv = _target_key(n.func.value)
                if not recv:
                    continue
                if n.func.attr == 'pop' and len(n.args) == 1 and isinstance(n.args[0], ast.Constant) and n.args[0].value == 0 and type(n.args[0].value) is int:
                    add('pop0', recv, n, where, line, f'from collections import deque\n{recv} = deque({recv})  # bir kez\n... {recv}.popleft() ...')
                elif n.func.attr in ('count', 'index') and len(n.args) == 1 and loop and _string_method_call(n, recv, types):
                    pass
                elif n.func.attr == 'count' and len(n.args) == 1 and loop:
                    add('count', recv, n, where, line, f'from collections import Counter\nsayac = Counter({recv})  # döngüden önce\n... sayac[{ast.unparse(n.args[0])}] ...')
                elif n.func.attr == 'index' and len(n.args) == 1 and loop:
                    add('index', recv, n, where, line, f'konum = {{}}\nfor i, v in enumerate({recv}):\n    konum.setdefault(v, i)\n... konum[{ast.unparse(n.args[0])}] ...')
            if isinstance(n, ast.AugAssign) and isinstance(n.op, ast.Add) and isinstance(n.target, ast.Name) and n.target.id in strings and loop:
                add('strjoin', n.target.id, n, where, line, f'parcalar = []\n... parcalar.append(...) ...\n{n.target.id} = "".join(parcalar)')
        for seq in _stmt_lists(scope):
            for i in range(len(seq) - 1):
                a, b = seq[i], seq[i + 1]
                if isinstance(a, ast.Expr) and isinstance(b, ast.Expr):
                    r1, r2 = _target_key(_method_call(a.value, 'append', 1)), _target_key(_method_call(b.value, 'sort', 0))
                    if r1 and r1 == r2:
                        add('insort', r1, a, where, lines[a.lineno - 1].strip() + ' / ' + lines[b.lineno - 1].strip(),
                            f'import bisect\nbisect.insort({r1}, {ast.unparse(a.value.args[0])})')
                if isinstance(a, ast.Assign) and len(a.targets) == 1 and isinstance(a.value, ast.Call) and _name(a.value.func, 'min') and len(a.value.args) == 1 and isinstance(b, ast.Expr):
                    src_key = _target_key(a.value.args[0])
                    if src_key and _target_key(_method_call(b.value, 'remove', 1)) == src_key:
                        add('heap', src_key, a, where, lines[a.lineno - 1].strip() + ' / ' + lines[b.lineno - 1].strip(),
                            f'import heapq\nheapq.heapify({src_key})  # bir kez\n{ast.unparse(a.targets[0])} = heapq.heappop({src_key})')
        for f in find_algorithms(scope, src, where):
            found[(f['kind'], f['name'], where, f['lineNos'][0])] = f
        if scope is not tree:
            for f in find_numpy(scope, where):
                f.update(static=True, examples=[dict(line=f['lineNos'][0], before=lines[f['lineNos'][0] - 1].strip(), after=f['hint'])])
                found[('numpy', f['name'], where, f['lineNos'][0])] = f
    out = list(found.values())
    for f in out:
        f['lineNos'].sort()
    out.sort(key=lambda f: f['lineNos'][0])
    return out


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def analyze(src):
    if not src.strip():
        raise UserError('Kod alanı boş. Bir fonksiyon yapıştır veya hazır örneklerden birini seç.')
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        raise syntax_error(e, src)
    norm = ast.unparse(tree)
    reasons = []
    has_top_fn = any(isinstance(n, ast.FunctionDef) for n in tree.body)
    if not has_top_fn:
        if any(isinstance(n, ast.ClassDef) for n in tree.body):
            reasons.append('kodda doğrudan çağrılabilecek bir fonksiyon yok, yalnızca sınıf metotları var')
        else:
            reasons.append('kodda fonksiyon tanımı yok')
    if any(not isinstance(n, (ast.FunctionDef, ast.ClassDef, ast.Import, ast.ImportFrom)) and not _is_docstring(n) for n in tree.body):
        reasons.append('dosyada doğrudan çalışan komutlar var (ör. if __name__ == "__main__")')
    reasons += blocking_calls(tree)
    if not reasons:
        try:
            tree, fn, params = parse_source(src)
        except ValueError as e:
            reasons.append(str(e).rstrip('.'))
    mode_reason = None
    if reasons:
        text = '; '.join(reasons)
        mode_reason = 'Bu kod tek bir fonksiyon olarak çalıştırılamıyor: ' + text + '. Bu yüzden statik analiz yapıldı.'
    if mode_reason is not None:
        classes = sum(isinstance(n, ast.ClassDef) for n in ast.walk(tree))
        funcs = sum(isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) for n in ast.walk(tree))
        findings = static_scan(tree, src)
        for i, f in enumerate(findings):
            f['id'] = 'f' + str(i)
        return dict(mode='static', modeReason=mode_reason, normSrc=norm,
                    P=dict(fname=None, params=[], lines=src.splitlines(), classes=classes, functions=funcs),
                    findings=findings)
    findings = _classic(src, tree, fn, params)
    for finder in (find_index, find_insort, find_heap, find_slots):
        findings += finder(tree, fn, params)
    findings += find_numpy(fn, fn.name)
    findings += find_algorithms(fn, src, fn.name)
    for i, f in enumerate(findings):
        f['id'] = 'f' + str(i)
    return dict(mode='run', modeReason=None, normSrc=norm,
                P=dict(fname=fn.name, params=params, lines=src.splitlines()), findings=findings)


def _load(src, fname, prepared=None):
    ns = {'__name__': '__structscope__', 'deque': deque, 'Counter': Counter}
    if prepared is not None:
        ns['__sc_prepared'] = prepared
    exec(compile(src, '<StructScope>', 'exec'), ns)
    return ns[fname]


def _user_object(x):
    return getattr(type(x), '__module__', None) == '__structscope__' and not isinstance(x, type)


def _fields(x):
    out = dict(getattr(x, '__dict__', {}))
    for klass in type(x).__mro__:
        for name in getattr(klass, '__slots__', ()):
            if hasattr(x, name):
                out[name] = getattr(x, name)
    return out


def _same(a, b):
    if _user_object(a) and _user_object(b):
        # Each run defines its own class object; compare by class name and field values.
        return type(a).__qualname__ == type(b).__qualname__ and _same(_fields(a), _fields(b))
    if type(a) is not type(b):
        return False
    if isinstance(a, dict):
        return len(a) == len(b) and all(k in b and _same(v, b[k]) for k, v in a.items())
    if isinstance(a, (list, tuple, deque)):
        return len(a) == len(b) and all(_same(x, y) for x, y in zip(a, b))
    if isinstance(a, (set, frozenset)):
        return a == b
    return bool(a == b)


class LimitedOutput(io.StringIO):
    def write(self, s):
        if self.tell() + len(s) > 20000:
            raise ValueError('Yazdırılan çıktı 20.000 karakter sınırını aştı.')
        return super().write(s)


def observe(src, fname, args):
    argv = copy.deepcopy(args)
    out = LimitedOutput()
    with contextlib.redirect_stdout(out):
        fn = _load(src, fname)
        try:
            value = fn(*argv)
            err = None
        except Exception as e:
            value, err = None, (type(e).__name__, str(e))
    return dict(value=value, args=argv, stdout=out.getvalue(), error=err)


def _short(x):
    return repr(x)[:1800]


def verify(src, alt, fname, cases):
    matches, valid = 0, 0
    for label, args in cases:
        a = observe(src, fname, args)
        b = observe(alt, fname, args)
        field = next((k for k in ('error', 'value', 'args', 'stdout') if not _same(a[k], b[k])), None)
        if field:
            return dict(status='diff', tested=matches + 1, case=label, field=field,
                        input=_short(args), original=_short(a[field]), alternative=_short(b[field]))
        matches += 1
        valid += a['error'] is None
    return dict(status='same' if valid else 'inconclusive', tested=matches, valid=valid,
                note='Sonuç, girdi sonrası durum, hata ve stdout kontrol edildi. Test başarısı genel doğruluk kanıtı değildir.')


# ---------------------------------------------------------------------------
# Standard hardware benchmark (community comparison). Fixed sizes and seeds so that
# results from different devices are comparable.
# ---------------------------------------------------------------------------

def hardware_bench(repeats=5):
    rnd = random.Random(2026)
    data = [rnd.randrange(10_000) for _ in range(2_000)]
    queries = [rnd.randrange(10_000) for _ in range(2_000)]
    big = [rnd.randrange(1_000_000) for _ in range(100_000)]

    def list_member():
        return sum(1 for q in queries if q in data)

    def set_member():
        s = set(data)
        return sum(1 for q in queries if q in s)

    def list_queue():
        q = list(range(20_000))
        while q:
            q.pop(0)

    def deque_queue():
        q = deque(range(20_000))
        while q:
            q.popleft()

    def sort_ints():
        return sorted(big)

    def dict_build():
        return {x: i for i, x in enumerate(big)}

    # (id, label, function, inner repetitions): fast tests repeat inside one timed sample so that
    # every sample stays well above the browser timer step; the reported time is per call.
    tests = [('list_member', 'Liste üyeliği (2.000 × 2.000)', list_member, 1),
             ('set_member', 'set üyeliği (2.000 × 2.000)', set_member, 40),
             ('list_queue', 'list.pop(0) kuyruğu (20.000)', list_queue, 1),
             ('deque_queue', 'deque.popleft kuyruğu (20.000)', deque_queue, 8),
             ('sort_ints', 'Sıralama (100.000 sayı)', sort_ints, 1),
             ('dict_build', 'Sözlük kurma (100.000)', dict_build, 1)]
    out = []
    for tid, label, fn, inner in tests:
        fn()  # warmup
        times = []
        for _ in range(repeats):
            t0 = time.perf_counter()
            for _ in range(inner):
                fn()
            times.append((time.perf_counter() - t0) / inner)
        out.append(dict(id=tid, label=label, ms=round(statistics.median(times) * 1000, 3)))
    return dict(version=VERSION, python=platform.python_version(), platform=sys.platform, repeats=repeats, tests=out)


def make_args(n, k, seed, scenario='random', queries='many'):
    """queries: 'many' (all lists size n), 'one' (first list size 1) or an int (first list size)."""
    rnd = random.Random(seed)
    values = []
    for p in range(k):
        size = n
        if k > 1 and p == 0:
            if queries == 'one':
                size = 1
            elif isinstance(queries, int) and not isinstance(queries, bool):
                size = queries
        if scenario == 'repeated':
            arr = [rnd.randrange(5) for _ in range(size)]
        elif scenario == 'unique':
            arr = list(range(size)); rnd.shuffle(arr)
        elif scenario == 'sorted':
            arr = sorted(rnd.randrange(max(1, n * 2)) for _ in range(size))
        elif scenario == 'absent':
            arr = [rnd.randrange(max(1, n)) + p * (n + 1) for _ in range(size)]
        else:
            arr = [rnd.randrange(max(1, n * 2)) for _ in range(size)]
        values.append(arr)
    return values


def test_cases(k, custom, scenario, queries):
    cases = [('Kullanıcı girdisi', custom)]
    for label, data in [('Boş', []), ('Tek eleman', [1]), ('Tekrarlı', [2, 2, 2, 2]), ('Negatif', [-3, 0, -3, 2]), ('Sıralı', [0, 1, 2, 3]), ('Ters sıralı', [3, 2, 1, 0])]:
        cases.append((label, [data.copy() for _ in range(k)]))
    for seed in range(8):
        cases.append((f'Üretilen #{seed + 1}', make_args(19 + seed * 3, k, seed, scenario, queries)))
    return cases


TARGET_SAMPLE = 0.002   # aim for at least 2 ms per sample, well above the browser timer step (~0.1 ms)
MAX_INNER = 200
MAX_COPY_ITEMS = 2_000_000


def _size_of(args):
    return sum(len(a) if isinstance(a, (list, tuple, dict, set, str)) else 1 for a in args)


def _measure(fn, args, repeats, cap, target=TARGET_SAMPLE, max_inner=MAX_INNER):
    def call(inner=1):
        # Fresh input copies are made before the timer starts; copying is not measured.
        copies = [copy.deepcopy(args) for _ in range(inner)]
        out = LimitedOutput()
        with contextlib.redirect_stdout(out):
            start = time.perf_counter()
            for a in copies:
                fn(*a)
            return (time.perf_counter() - start) / inner
    warm = call()
    if warm > cap:
        return dict(t=warm, best=warm, maximum=warm, spread=0, samples=[warm], over=True, inner=1)
    # Very short calls are repeated inside one timed sample so the timer resolution does not dominate.
    inner = 1
    if warm < target:
        inner = min(max_inner, max(1, int(target / max(warm, 1e-6)) + 1),
                    max(1, MAX_COPY_ITEMS // max(1, _size_of(args))))
    samples = []
    for _ in range(repeats):
        gc.collect()
        samples.append(call(inner))
    med = statistics.median(samples)
    return dict(t=med, best=min(samples), maximum=max(samples),
                spread=(max(samples) - min(samples)) / max(med, 1e-12), samples=samples, over=False, inner=inner)


def bench(src, fname, args, repeats=5, cap=0.5, finding=None, target=None):
    fn = _load(src, fname)
    # target: longer samples for tiny inputs (crossover finder), so the coarse browser timer does not tie them.
    r = _measure(fn, args, repeats, cap, *((min(float(target), 0.05), 20000) if target else ()))
    # These are independent diagnostic measurements; their sum is not a replacement for total.
    if finding and finding.get('prepConstructor') and not r['over']:
        ctor = {'set': set, 'Counter': Counter, 'deque': deque}[finding['prepConstructor']]
        params = parse_source(src)[2]
        pos = params.index(finding['sourceParam'])
        prep_samples = []
        body_samples = []
        tree, fnast, _ = parse_source(src)
        fnast.body[finding['prepIndex']] = ast.parse(f"{finding['prepDest']} = __sc_prepared").body[0]
        ast.fix_missing_locations(tree)
        bodyfn = _load(ast.unparse(tree), fname)
        for _ in range(repeats):
            a = copy.deepcopy(args)
            start = time.perf_counter(); cached = ctor(a[pos]); prep_samples.append(time.perf_counter() - start)
            bodyfn.__globals__['__sc_prepared'] = cached
            with contextlib.redirect_stdout(LimitedOutput()):
                start = time.perf_counter(); bodyfn(*a); body_samples.append(time.perf_counter() - start)
        r.update(prepare=statistics.median(prep_samples), body=statistics.median(body_samples))
    return r


def memory(src, fname, args):
    try:
        import tracemalloc
        fn = _load(src, fname)
        a = copy.deepcopy(args)
        gc.collect()
        tracemalloc.start()
        with contextlib.redirect_stdout(LimitedOutput()):
            fn(*a)
        _, peak = tracemalloc.get_traced_memory()
        return peak
    except Exception:
        return None
    finally:
        try:
            tracemalloc.stop()
        except Exception:
            pass


class TraceLimit(Exception):
    pass


def trace(src, fname, args, limit=160):
    # This is a real line trace of the submitted function with the user's inputs.
    fn = _load(src, fname)
    events = []
    def hook(frame, event, arg):
        if frame.f_code is fn.__code__ and event in ('line', 'return', 'exception'):
            if len(events) >= limit:
                raise TraceLimit()
            state = {}
            for key, val in frame.f_locals.items():
                if isinstance(val, (list, tuple, deque, set, frozenset)):
                    state[key] = dict(type=type(val).__name__, values=[_short(v)[:50] for v in list(val)[:16]], size=len(val))
                elif isinstance(val, dict):
                    state[key] = dict(type=type(val).__name__, text=_short(dict(list(val.items())[:12])))
                else:
                    state[key] = dict(type=type(val).__name__, text=_short(val)[:180])
            events.append(dict(line=frame.f_lineno, event=event, state=state,
                               value=_short(arg)[:200] if event == 'return' else None))
        return hook
    truncated = False
    error = None
    try:
        with contextlib.redirect_stdout(LimitedOutput()):
            sys.settrace(hook)
            fn(*copy.deepcopy(args))
    except TraceLimit:
        truncated = True
    except Exception as e:
        error = type(e).__name__ + ': ' + str(e)
    finally:
        sys.settrace(None)
    return dict(events=events, truncated=truncated, error=error)


class ProfileBudget(Exception):
    pass


def profile(src, fname, args, budget=3.0, max_events=400_000):
    """Per-line hit counts and time share for the submitted function under a line tracer.

    Time between two line events of the function's own frame is charged to the earlier line;
    calls into other functions are included in the calling line. Tracing slows execution, so
    only the relative shares are meaningful, not the absolute times.
    """
    fn = _load(src, fname)
    code = fn.__code__
    stats = {}
    state = dict(line=None, t=None, events=0)
    clock = time.perf_counter
    deadline = clock() + budget

    def charge(now):
        if state['line'] is not None:
            st = stats.setdefault(state['line'], [0, 0.0])
            st[1] += now - state['t']

    def hook(frame, event, arg):
        if frame.f_code is not code:
            return None
        if event in ('line', 'return'):
            now = clock()
            charge(now)
            state['events'] += 1
            if state['events'] > max_events or now > deadline:
                raise ProfileBudget()
            if event == 'line':
                stats.setdefault(frame.f_lineno, [0, 0.0])[0] += 1
                state['line'], state['t'] = frame.f_lineno, clock()
            else:
                state['line'] = None
        return hook

    partial, error = False, None
    a = copy.deepcopy(args)
    try:
        with contextlib.redirect_stdout(LimitedOutput()):
            sys.settrace(hook)
            fn(*a)
    except ProfileBudget:
        partial = True
    except Exception as e:
        error = type(e).__name__ + ': ' + str(e)
    finally:
        sys.settrace(None)
    total = sum(v[1] for v in stats.values()) or 1e-12
    lines = [dict(line=ln, hits=v[0], time=v[1], share=v[1] / total) for ln, v in sorted(stats.items())]
    return dict(lines=lines, total=total, events=state['events'], partial=partial, error=error,
                offset=code.co_firstlineno)


# ---------------------------------------------------------------------------
# Phase 6 laboratory: operation recording, repeated-work detection (Toddler, ICSE'13),
# workload-based structure selection (Brainy PLDI'11, CollectionSwitch CGO'18),
# limited composite-structure synthesis (Cozy PLDI'16) and function extraction for the
# performance time machine.
# ---------------------------------------------------------------------------

_REC = None
_USER_FILE = '<StructScope>'


def _user_frame():
    f = sys._getframe(2)
    while f is not None and f.f_code.co_filename != _USER_FILE:
        f = f.f_back
    return f


class _Recorder:
    def __init__(self, limit=400, seq_limit=60000):
        self.limit, self.seq_limit = limit, seq_limit
        self.ops, self.structs, self.labels = [], {}, {}
        self.version, self.seq, self.seq_total = {}, {}, 0
        self.scans, self.calls = {}, {}
        self.quiet = 0
        self.truncated = False
        self.counter = Counter()

    def label(self, obj, kind, name=None):
        key = id(obj)
        if key in self.labels:
            return self.labels[key]
        f = _user_frame()
        depth = 0
        while f is not None and name is None and depth < 6:
            if f.f_code.co_filename == _USER_FILE:
                for k, v in f.f_locals.items():
                    if v is obj and not k.startswith('__'):
                        name = k
                        break
            f, depth = f.f_back, depth + 1
        self.counter[kind] += 1
        lab = name or f'{kind}#{self.counter[kind]}'
        if lab in self.structs:
            lab = f'{lab}#{self.counter[kind]}'
        self.labels[key] = lab
        base = next(b for b in type(obj).__mro__ if b in (list, set, deque, dict))
        items = list(dict.items(obj)) if base is dict else list(base.__iter__(obj))
        self.structs[lab] = dict(type=kind, name=name, init=[_short(v)[:40] for v in items[:64]],
                                 initLen=len(items), initValues=items[:20000],
                                 totals=dict(compare=0, shift=0, hash=0, resize=0, read=0, ops=0),
                                 profile=Counter())
        self.version[lab] = 0
        self._keep = getattr(self, '_keep', [])
        self._keep.append(obj)  # keep ids stable for the whole run
        return lab

    def rec(self, obj, kind, op, x=None, i=None, compare=0, shift=0, hsh=0, read=0, resized=False,
            mutates=False, seq=None, extra=None):
        if self.quiet:
            return
        lab = self.label(obj, kind)
        st = self.structs[lab]
        if st['name'] is None and st.get('tries', 0) < 4:
            # A structure built inside an expression gets its variable name on a later operation.
            st['tries'] = st.get('tries', 0) + 1
            f = _user_frame()
            for k, v in (f.f_locals.items() if f is not None else ()):
                if v is obj and not k.startswith('__'):
                    st['name'] = k
                    break
        t = st['totals']
        t['compare'] += compare; t['shift'] += shift; t['hash'] += hsh; t['read'] += read; t['ops'] += 1
        if resized:
            t['resize'] += 1
        st['profile'][op] += 1
        f = _user_frame()
        line = f.f_lineno if f is not None else None
        if op in ('in', 'index', 'count', 'remove', 'iter') or op in _AGG:
            key = (lab, self.version[lab], line, op)
            cost = compare or read
            s = self.scans.setdefault(key, [0, 0])
            s[0] += 1; s[1] += cost
        if mutates:
            self.version[lab] += 1
        if seq is not None and self.seq_total < self.seq_limit:
            self.seq.setdefault(lab, []).append(seq)
            self.seq_total += 1
        elif seq is not None:
            self.truncated = True
        if len(self.ops) < self.limit:
            e = dict(s=lab, t=kind, op=op, n=len(obj), line=line)
            if x is not None:
                e['x'] = _short(x)[:40]
                if kind in ('set', 'dict', 'Counter'):
                    try:
                        e['h'] = hash(x) & 0xFFFFFFFF
                    except TypeError:
                        pass
            if i is not None:
                e['i'] = i
            if compare: e['cmp'] = compare
            if shift: e['shift'] = shift
            if resized: e['resized'] = True
            if extra: e.update(extra)
            self.ops.append(e)


_AGG = ('sum', 'min', 'max', 'sorted')


def _r():
    return _REC


def _pre(obj, kind):
    # Label a container before its first change so its recorded starting contents are right.
    r = _REC
    if r and not r.quiet and id(obj) not in r.labels:
        r.label(obj, kind)
    return r


def _built(obj, kind):
    # Construction from an iterable: every element is hashed (set/dict/Counter) or copied (deque).
    r = _REC
    if not r or r.quiet:
        return
    r.label(obj, kind)
    n = len(obj)
    if not n:
        return
    keys = list(dict.keys(obj)) if isinstance(obj, dict) else list(set.__iter__(obj)) if isinstance(obj, set) else list(deque.__iter__(obj))
    hs = []
    if kind != 'deque':
        for k in keys[:64]:
            try:
                hs.append(hash(k) & 0xFFFFFFFF)
            except TypeError:
                hs.append(0)
    r.rec(obj, kind, 'build', hsh=n if kind != 'deque' else 0, read=n,
          extra=dict(vals=[_short(k)[:40] for k in keys[:64]], hs=hs))


def _list_cap(lst):
    # sys.getsizeof grows with the allocated capacity of the list, not with its length.
    try:
        return sys.getsizeof(lst)
    except Exception:
        return 0


class _LList(list):
    def __contains__(self, x):
        r = _r()
        try:
            i = list.index(self, x)
        except ValueError:
            i = -1
        if r:
            n = len(self)
            r.rec(self, 'list', 'in', x, i, compare=(i + 1 if i >= 0 else n), seq=('in', x))
        return i >= 0

    def index(self, x, *a):
        r = _r()
        try:
            i = list.index(self, x, *a)
        except ValueError:
            if r: r.rec(self, 'list', 'index', x, -1, compare=len(self), seq=('index', x))
            raise
        if r: r.rec(self, 'list', 'index', x, i, compare=i + 1, seq=('index', x))
        return i

    def count(self, x):
        c = list.count(self, x)
        r = _r()
        if r: r.rec(self, 'list', 'count', x, c, compare=len(self), seq=('count', x))
        return c

    def append(self, x):
        r = _pre(self, 'list')
        before = _list_cap(self)
        list.append(self, x)
        if r: r.rec(self, 'list', 'append', x, len(self) - 1, resized=_list_cap(self) != before, mutates=True, seq=('append', x),
                    extra=dict(cap=(_list_cap(self) - sys.getsizeof([])) // 8))

    def extend(self, it):
        r = _pre(self, 'list')
        items = list(it)
        list.extend(self, items)
        if r: r.rec(self, 'list', 'extend', len(items), mutates=True, seq=('extend', items))

    def insert(self, i, x):
        r = _pre(self, 'list')
        n = len(self)
        j = max(0, min(n, i if i >= 0 else n + i))
        list.insert(self, i, x)
        if r: r.rec(self, 'list', 'insert0' if j == 0 and n else 'insert', x, j, shift=n - j, mutates=True,
                    seq=('append', x) if j == n else ('insert', (j, x)))

    def pop(self, i=-1):
        r = _pre(self, 'list')
        n = len(self)
        j = i if i >= 0 else n + i
        v = list.pop(self, i)
        if r: r.rec(self, 'list', 'pop0' if j == 0 else 'pop', v, j, shift=max(0, n - 1 - j), mutates=True,
                    seq=('pop', 0 if j == 0 else -1 if j == n - 1 else j))
        return v

    def remove(self, x):
        r = _pre(self, 'list')
        try:
            i = list.index(self, x)
        except ValueError:
            i = -1
        n = len(self)
        list.remove(self, x)
        if r: r.rec(self, 'list', 'remove', x, i, compare=i + 1, shift=n - 1 - i, mutates=True, seq=('remove', x))

    def __iter__(self):
        r = _r()
        if r: r.rec(self, 'list', 'iter', read=len(self), seq=('iter', None))
        return list.__iter__(self)

    def __setitem__(self, k, v):
        list.__setitem__(self, k, v)
        r = _r()
        if r and not r.quiet:
            r.label(self, 'list'); r.version[r.labels[id(self)]] += 1

    def __delitem__(self, k):
        list.__delitem__(self, k)
        r = _r()
        if r and not r.quiet:
            r.label(self, 'list'); r.version[r.labels[id(self)]] += 1

    def __iadd__(self, other):
        self.extend(other)
        return self

    def sort(self, *a, **kw):
        list.sort(self, *a, **kw)
        r = _r()
        if r: r.rec(self, 'list', 'sort', read=len(self), mutates=True, seq=('sort', None))

    def reverse(self):
        list.reverse(self)
        r = _r()
        if r: r.rec(self, 'list', 'reverse', read=len(self), mutates=True)

    def clear(self):
        list.clear(self)
        r = _r()
        if r: r.rec(self, 'list', 'clear', mutates=True, seq=('clear', None))


def _set_table(n):
    """Table size of a CPython set after n one-by-one insertions (resize when fill*5 >= mask*3)."""
    size = 8
    while True:
        limit = ((size - 1) * 3 + 4) // 5
        if n < limit:
            return size
        target = limit * 4 if limit <= 50000 else limit * 2
        size = 8
        while size <= target:
            size <<= 1


class _LSet(set):
    def __init__(self, it=()):
        set.__init__(self, it)
        _built(self, 'set')

    def add(self, x):
        r = _pre(self, 'set')
        before = len(self)
        set.add(self, x)
        if r:
            n = len(self)
            r.rec(self, 'set', 'add', x, hsh=1, resized=n != before and _set_table(n) != _set_table(before), mutates=n != before, seq=('add', x))

    def __contains__(self, x):
        v = set.__contains__(self, x)
        r = _r()
        if r: r.rec(self, 'set', 'in', x, 1 if v else -1, hsh=1, seq=('in', x))
        return v

    def discard(self, x):
        set.discard(self, x)
        r = _r()
        if r: r.rec(self, 'set', 'discard', x, hsh=1, mutates=True, seq=('discard', x))

    def remove(self, x):
        set.remove(self, x)
        r = _r()
        if r: r.rec(self, 'set', 'remove', x, hsh=1, mutates=True, seq=('discard', x))


class _LDeque(deque):
    def __init__(self, it=(), maxlen=None):
        deque.__init__(self, it, maxlen)
        _built(self, 'deque')

    def append(self, x):
        deque.append(self, x)
        r = _r()
        if r: r.rec(self, 'deque', 'append', x, mutates=True, seq=('append', x))

    def appendleft(self, x):
        deque.appendleft(self, x)
        r = _r()
        if r: r.rec(self, 'deque', 'appendleft', x, mutates=True, seq=('insert', (0, x)))

    def pop(self):
        v = deque.pop(self)
        r = _r()
        if r: r.rec(self, 'deque', 'pop', v, mutates=True, seq=('pop', -1))
        return v

    def popleft(self):
        v = deque.popleft(self)
        r = _r()
        if r: r.rec(self, 'deque', 'popleft', v, 0, mutates=True, seq=('pop', 0))
        return v

    def __contains__(self, x):
        n = len(self)
        i = -1
        for j, v in enumerate(deque.__iter__(self)):
            if v == x:
                i = j
                break
        r = _r()
        if r: r.rec(self, 'deque', 'in', x, i, compare=(i + 1 if i >= 0 else n), seq=('in', x))
        return i >= 0


class _LDict(dict):
    _kind = 'dict'

    def __init__(self, *a, **kw):
        dict.__init__(self, *a, **kw)
        _built(self, self._kind)

    def __getitem__(self, k):
        r = _r()
        if r: r.rec(self, self._kind, 'get', k, hsh=1, seq=('get', k))
        return dict.__getitem__(self, k)

    def get(self, k, d=None):
        r = _r()
        if r: r.rec(self, self._kind, 'get', k, hsh=1, seq=('get', k))
        return dict.get(self, k, d)

    def __contains__(self, k):
        v = dict.__contains__(self, k)
        r = _r()
        if r: r.rec(self, self._kind, 'in', k, 1 if v else -1, hsh=1, seq=('in', k))
        return v

    def __setitem__(self, k, v):
        new = not dict.__contains__(self, k)
        dict.__setitem__(self, k, v)
        r = _r()
        if r: r.rec(self, self._kind, 'set', k, hsh=1, mutates=True, resized=new and _set_table(len(self)) != _set_table(len(self) - 1))


class _LCounter(Counter):
    def __init__(self, *a, **kw):
        Counter.__init__(self, *a, **kw)
        _built(self, 'Counter')

    def __getitem__(self, k):
        r = _r()
        if r: r.rec(self, 'Counter', 'get', k, hsh=1, seq=('count', k))
        return Counter.__getitem__(self, k)


def _agg_wrapper(name, fn):
    def wrapped(*a, **kw):
        r = _r()
        target = a[0] if a else None
        if r and isinstance(target, _LList) and not r.quiet:
            r.rec(target, 'list', name, read=len(target), seq=(name, None))
            r.quiet += 1
            try:
                return fn(*a, **kw)
            finally:
                r.quiet -= 1
        return fn(*a, **kw)
    wrapped.__name__ = name
    return wrapped


class _Instrument(ast.NodeTransformer):
    """Wraps list/set/dict displays and comprehensions so locally built collections are recorded too."""
    def _wrap(self, node, name):
        self.generic_visit(node)
        return ast.copy_location(ast.Call(ast.Name(name, ast.Load()), [node], []), node)

    def visit_List(self, node):
        return self._wrap(node, '__sc_L') if isinstance(node.ctx, ast.Load) else self.generic_visit(node)

    def visit_ListComp(self, node):
        return self._wrap(node, '__sc_L')

    def visit_Set(self, node):
        return self._wrap(node, '__sc_S')

    def visit_SetComp(self, node):
        return self._wrap(node, '__sc_S')

    def visit_Dict(self, node):
        return self._wrap(node, '__sc_D')

    def visit_DictComp(self, node):
        return self._wrap(node, '__sc_D')


def _load_instrumented(src, fname):
    tree = _Instrument().visit(ast.parse(src))
    ast.fix_missing_locations(tree)
    ns = {'__name__': '__structscope__'}
    exec(compile(tree, _USER_FILE, 'exec'), ns)
    import builtins
    ns.update(__sc_L=_LList, __sc_S=_LSet, __sc_D=_LDict, list=_LList, set=_LSet, dict=_LDict,
              deque=_LDeque, Counter=_LCounter, **{k: _agg_wrapper(k, getattr(builtins, k)) for k in _AGG})
    return ns[fname]


def _wrap_arg(v):
    if isinstance(v, list):
        return _LList(v)
    return v


def _memo_key(v, rec):
    if isinstance(v, (_LList, _LSet, _LDict, _LDeque)):
        lab = rec.labels.get(id(v))
        return ('obj', lab or id(v), rec.version.get(lab, 0))
    try:
        return repr(v)[:120]
    except Exception:
        return id(v)


def oplog(src, fname, args, limit=400, synth=False, budget=4.0):
    global _REC
    fn = _load_instrumented(src, fname)
    rec = _Recorder(limit=limit)
    calls = Counter()
    first = {}
    deadline = time.perf_counter() + budget

    def prof(frame, event, arg):
        if event == 'call' and frame.f_code.co_filename == _USER_FILE and not frame.f_code.co_name.startswith('<'):
            co = frame.f_code
            key = (co.co_name,) + tuple(_memo_key(frame.f_locals.get(v), rec) for v in co.co_varnames[:co.co_argcount])
            calls[key] += 1
            first.setdefault(key, frame.f_back.f_lineno if frame.f_back and frame.f_back.f_code.co_filename == _USER_FILE else co.co_firstlineno)
            if time.perf_counter() > deadline:
                raise ProfileBudget()

    error, partial = None, False
    _REC = rec
    try:
        argv = [_wrap_arg(v) for v in copy.deepcopy(args)]
        pnames = fn.__code__.co_varnames[:fn.__code__.co_argcount]
        for v, pname in zip(argv, pnames):
            if isinstance(v, _LList):
                rec.label(v, 'list', pname)
        with contextlib.redirect_stdout(LimitedOutput()):
            sys.setprofile(prof)
            try:
                fn(*argv)
            finally:
                sys.setprofile(None)
    except ProfileBudget:
        partial = True
    except Exception as e:
        error = type(e).__name__ + ': ' + str(e)
    finally:
        _REC = None

    out = dict(ops=rec.ops, truncated=len(rec.ops) >= limit, partial=partial, error=error,
               structs={k: dict(type=v['type'], name=v['name'], init=v['init'], initLen=v['initLen'],
                                totals=v['totals'], profile=dict(v['profile'])) for k, v in rec.structs.items()},
               redundant=_redundancy(rec), memo=_memo_report(calls, first))
    if synth:
        out['synth'] = synthesize(rec)
    return out


def _redundancy(rec):
    """Toddler-style: the same unchanged container read again and again from the same line."""
    groups = {}
    for (lab, ver, line, op), (count, cost) in rec.scans.items():
        g = groups.setdefault((lab, line, op), dict(struct=lab, line=line, op=op, scans=0, repeated=0, cost=0, versions=0))
        g['scans'] += count
        g['cost'] += cost
        g['versions'] += 1
        if count > 1:
            g['repeated'] += count - 1
    out = []
    for g in groups.values():
        if (g['repeated'] >= 2 or g['scans'] >= 10) and g['cost'] >= 20 * g['scans'] ** 0.5:
            g['unchanged'] = g['versions'] == 1
            g['type'] = rec.structs[g['struct']]['type']
            out.append(g)
    out.sort(key=lambda g: -g['cost'])
    return out[:8]


def _memo_report(calls, first):
    by_fn = {}
    for key, c in calls.items():
        d = by_fn.setdefault(key[0], dict(func=key[0], calls=0, distinct=0, repeated=0, line=first.get(key)))
        d['calls'] += c
        d['distinct'] += 1
        d['repeated'] += c - 1
    return sorted([d for d in by_fn.values() if d['repeated'] >= 3 and d['repeated'] >= d['calls'] * 0.2], key=lambda d: -d['repeated'])


# --- Limited structure synthesis (Cozy, PLDI'16): choose components from the recorded workload.

_SYNTH_PARTS = {
    'deque': ('collections.deque', 'baştan çıkarma/ekleme O(1)'),
    'set': ('set (üyelik indeksi)', 'üyelik O(1) ortalama'),
    'counter': ('Counter (sayım indeksi)', 'count O(1) ortalama'),
    'pos': ('dict (değer → ilk konum)', 'index O(1) ortalama'),
    'total': ('tutulan toplam', 'sum O(1)'),
    'sorted': ('sıralı liste + bisect', 'sorted() kopyası O(n), ekleme O(n) ama sıralama yok'),
    'heap': ('heapq (min yığını)', 'min O(1), ekleme O(log n)'),
}


def _design(profile):
    p = profile
    queries = p.get('in', 0) + p.get('count', 0) + p.get('index', 0) + p.get('sum', 0) + p.get('min', 0) + p.get('max', 0) + p.get('sorted', 0)
    if p.get('pop0', 0) + p.get('insert0', 0) + queries == 0:
        return None
    parts = []
    removes = p.get('remove', 0)
    front = p.get('pop0', 0) + p.get('insert0', 0)
    middle = p.get('insert', 0)
    if front and not middle:
        parts.append('deque')
    if p.get('count', 0) or (p.get('in', 0) and removes):
        parts.append('counter')
    elif p.get('in', 0):
        parts.append('set' if not (front or p.get('pop', 0) or removes) else 'counter')
    if p.get('index', 0) and not (front or removes or middle or p.get('pop', 0)):
        parts.append('pos')
    if p.get('sum', 0):
        parts.append('total')
    if p.get('min', 0) and not (front or removes or p.get('max', 0) or p.get('pop', 0)):
        parts.append('heap')
    if p.get('sorted', 0) and not front:
        parts.append('sorted')
    return parts or None


_METHOD_OPS = {'append': ('append', 'extend'), '__contains__': ('in',), 'count': ('count',), 'index': ('index',),
               'pop': ('pop', 'pop0'), 'insert': ('insert', 'insert0'), 'remove': ('remove',), 'toplam': ('sum',),
               'en_kucuk': ('min',), 'en_buyuk': ('max',), 'sirali': ('sorted',)}


def _trim_methods(code, profile):
    """Keep only the methods the recorded workload uses (plus construction and iteration)."""
    used = {m for m, ops in _METHOD_OPS.items() if any(profile.get(o) for o in ops)}
    if used & {'pop', 'remove'}:
        used.add('_cikti')
    keep, out, skip = {'__init__', '__iter__', '__len__'} | used, [], False
    for line in code.split('\n'):
        if line.startswith('    def '):
            name = line[8:].split('(')[0]
            skip = name not in keep
        elif line and not line.startswith(' '):
            skip = False
        if not skip:
            out.append(line)
    text = '\n'.join(out)
    while '\n\n\n\n' in text:
        text = text.replace('\n\n\n\n', '\n\n\n')
    return text.rstrip() + '\n'


def _synth_code(parts):
    base = 'deque' if 'deque' in parts else 'list'
    sorted_mode = 'sorted' in parts
    L = ['import bisect' if sorted_mode else None, 'import heapq' if 'heap' in parts else None,
         'from collections import Counter, deque' if (base == 'deque' or 'counter' in parts) else None]
    L = [x for x in L if x]
    L += ['', '', 'class OzelYapi:', '    """StructScope önerisi: kaydedilen işlemlere göre birleştirilmiş yapı."""', '',
          '    def __init__(self, veri=()):',
          f'        self._veri = {"deque(veri)" if base == "deque" else "sorted(veri)" if sorted_mode else "list(veri)"}']
    if 'set' in parts: L.append('        self._kume = set(self._veri)')
    if 'counter' in parts: L.append('        self._sayim = Counter(self._veri)')
    if 'pos' in parts:
        L.append('        self._konum = {}')
        L.append('        for i, x in enumerate(self._veri):')
        L.append('            self._konum.setdefault(x, i)')
    if 'total' in parts: L.append('        self._toplam = sum(self._veri)')
    if 'heap' in parts: L += ['        self._yigin = list(self._veri)', '        heapq.heapify(self._yigin)']
    L += ['', '    def append(self, x):']
    if sorted_mode:
        L.append('        bisect.insort(self._veri, x)')
    else:
        if 'pos' in parts: L.append('        self._konum.setdefault(x, len(self._veri))')
        L.append('        self._veri.append(x)')
    if 'set' in parts: L.append('        self._kume.add(x)')
    if 'counter' in parts: L.append('        self._sayim[x] += 1')
    if 'total' in parts: L.append('        self._toplam += x')
    if 'heap' in parts: L.append('        heapq.heappush(self._yigin, x)')
    L += ['', '    def _cikti(self, x):']
    if 'counter' in parts: L += ['        self._sayim[x] -= 1', '        if not self._sayim[x]:', '            del self._sayim[x]']
    if 'set' in parts: L.append('        self._kume.discard(x)')
    if 'total' in parts: L.append('        self._toplam -= x')
    L.append('        return x')
    L += ['', '    def pop(self, i=-1):']
    if base == 'deque':
        L.append('        return self._cikti(self._veri.popleft() if i == 0 else self._veri.pop())')
    else:
        L.append('        return self._cikti(self._veri.pop(i))')
    L += ['', '    def insert(self, i, x):']
    if base == 'deque':
        L.append('        self._veri.appendleft(x) if i == 0 else self._veri.insert(i, x)')
    else:
        L.append('        self._veri.insert(i, x)')
    if 'set' in parts: L.append('        self._kume.add(x)')
    if 'counter' in parts: L.append('        self._sayim[x] += 1')
    if 'total' in parts: L.append('        self._toplam += x')
    L += ['', '    def remove(self, x):', '        self._veri.remove(x)', '        self._cikti(x)']
    L += ['', '    def __contains__(self, x):']
    L.append('        return x in self._kume' if 'set' in parts else '        return self._sayim[x] > 0' if 'counter' in parts else '        return x in self._veri')
    L += ['', '    def count(self, x):']
    L.append('        return self._sayim[x]' if 'counter' in parts else '        return self._veri.count(x)')
    L += ['', '    def index(self, x):']
    L.append('        return self._konum[x]' if 'pos' in parts else '        return self._veri.index(x)')
    L += ['', '    def toplam(self):', '        return self._toplam' if 'total' in parts else '        return sum(self._veri)']
    L += ['', '    def en_kucuk(self):', '        return self._yigin[0]' if 'heap' in parts else '        return self._veri[0]' if sorted_mode else '        return min(self._veri)']
    L += ['', '    def en_buyuk(self):', '        return self._veri[-1]' if sorted_mode else '        return max(self._veri)']
    L += ['', '    def sirali(self):', '        return list(self._veri)' if sorted_mode else '        return sorted(self._veri)']
    L += ['', '    def __iter__(self):', '        return iter(self._veri)', '', '    def __len__(self):', '        return len(self._veri)']
    return '\n'.join(L) + '\n'


class _Plain:
    """Baseline for the replay: the same API answered by a plain list, as the original code does."""
    def __init__(self, veri=()):
        self._veri = list(veri)
    def append(self, x): self._veri.append(x)
    def pop(self, i=-1): return self._veri.pop(i)
    def insert(self, i, x): self._veri.insert(i, x)
    def remove(self, x): self._veri.remove(x)
    def __contains__(self, x): return x in self._veri
    def count(self, x): return self._veri.count(x)
    def index(self, x): return self._veri.index(x)
    def toplam(self): return sum(self._veri)
    def en_kucuk(self): return min(self._veri)
    def en_buyuk(self): return max(self._veri)
    def sirali(self): return sorted(self._veri)
    def __iter__(self): return iter(self._veri)
    def __len__(self): return len(self._veri)


def _replay(obj, seq, sorted_mode=False):
    out = []
    for op, a in seq:
        try:
            if op == 'in': out.append(a in obj)
            elif op == 'count': out.append(obj.count(a))
            elif op == 'index': out.append(obj.index(a))
            elif op == 'append': obj.append(a)
            elif op == 'extend':
                for x in a: obj.append(x)
            elif op == 'insert': obj.insert(*a)
            elif op == 'pop': out.append(obj.pop(a))
            elif op == 'remove': obj.remove(a)
            elif op == 'sum': out.append(obj.toplam())
            elif op == 'min': out.append(obj.en_kucuk())
            elif op == 'max': out.append(obj.en_buyuk())
            elif op == 'sorted': out.append(obj.sirali())
            elif op == 'iter': out.append(len(obj) if sorted_mode else list(obj))
            else: return None
        except (ValueError, IndexError) as e:
            out.append(type(e).__name__)
    return out


_REPLAYABLE = {'in', 'count', 'index', 'append', 'extend', 'insert', 'pop', 'remove', 'sum', 'min', 'max', 'sorted', 'iter'}


def synthesize(rec):
    best = None
    for lab, st in rec.structs.items():
        if st['type'] != 'list':
            continue
        seq = rec.seq.get(lab, [])
        if not seq or any(op not in _REPLAYABLE for op, _ in seq):
            continue
        profile = dict(st['profile'])
        parts = _design(profile)
        if not parts:
            continue
        cost = st['totals']['compare'] + st['totals']['shift'] + st['totals']['read']
        if best is None or cost > best[0]:
            best = (cost, lab, st, seq, profile, parts)
    if best is None:
        return None
    _, lab, st, seq, profile, parts = best
    # Middle pops/inserts are not supported by the deque component.
    if 'deque' in parts and any((op == 'pop' and a not in (0, -1)) or (op == 'insert' and a[0] != 0) for op, a in seq):
        parts = [p for p in parts if p != 'deque']
    code = _synth_code(parts)
    ns = {}
    exec(compile(code, '<OzelYapi>', 'exec'), ns)
    klass = ns['OzelYapi']
    init = st['initValues']
    sorted_mode = 'sorted' in parts
    # Order-sensitive results (iteration, index, pop) are not comparable with a sorted base.
    if sorted_mode and any(op in ('index', 'pop', 'insert') for op, _ in seq):
        parts = [p for p in parts if p != 'sorted']
        code = _synth_code(parts); ns = {}; exec(compile(code, '<OzelYapi>', 'exec'), ns); klass = ns['OzelYapi']; sorted_mode = False
    a = _replay(_Plain(init), seq, sorted_mode)
    b = _replay(klass(init), seq, sorted_mode)
    same = a is not None and a == b

    def timeit(factory):
        samples = []
        for _ in range(5):
            obj = factory(init)
            gc.collect()
            t0 = time.perf_counter()
            _replay(obj, seq, sorted_mode)
            samples.append(time.perf_counter() - t0)
        return statistics.median(samples), samples
    tb, sb = timeit(_Plain)
    ts, ss = timeit(klass)
    return dict(struct=lab, parts=[dict(id=p, name=_SYNTH_PARTS[p][0], gain=_SYNTH_PARTS[p][1]) for p in parts], code=_trim_methods(code, profile),
                ops=len(seq), profile=profile, same=same, baseline=tb, synth=ts, samplesBase=sb, samplesSynth=ss,
                truncated=rec.truncated, initLen=len(init))


# --- Workload-based selection (Brainy / CollectionSwitch): per-operation costs measured on this device.

_CAL_OPS = {
    'list': {'in': 'x in d', 'append': 'd.append(x)', 'pop0': 'd.pop(0); d.append(x)', 'insert0': 'd.insert(0, x); d.pop()',
             'count': 'd.count(x)', 'index': 'd.index(y)', 'remove': 'd.remove(y); d.append(y)', 'pop': 'd.pop(); d.append(x)',
             'iter': 'for _ in d: pass', 'sum': 'sum(d)', 'min': 'min(d)', 'max': 'max(d)', 'sorted': 'sorted(d)'},
    'deque': {'in': 'x in d', 'append': 'd.append(x)', 'pop0': 'd.popleft(); d.append(x)', 'insert0': 'd.appendleft(x); d.pop()',
              'count': 'd.count(x)', 'index': 'd.index(y)', 'remove': 'd.remove(y); d.append(y)', 'pop': 'd.pop(); d.append(x)',
              'iter': 'for _ in d: pass', 'sum': 'sum(d)', 'min': 'min(d)', 'max': 'max(d)', 'sorted': 'sorted(d)'},
    'set': {'in': 'x in d', 'append': 'd.add(x)', 'remove': 'd.discard(y); d.add(y)', 'iter': 'for _ in d: pass',
            'sum': 'sum(d)', 'min': 'min(d)', 'max': 'max(d)', 'sorted': 'sorted(d)'},
    'Counter': {'in': 'd[x] > 0', 'append': 'd[x] += 1', 'count': 'd[x]', 'remove': 'd[y] -= 1; d[y] += 1',
                'iter': 'for _ in d.elements(): pass', 'sum': 'sum(d.elements())', 'min': 'min(d)', 'max': 'max(d)', 'sorted': 'sorted(d.elements())'},
}
# Semantics each structure keeps: set loses order and duplicates, Counter loses order.
_CAL_NOTES = {'list': 'sıra ve tekrar korunur', 'deque': 'sıra ve tekrar korunur', 'set': 'sıra ve tekrarlar kaybolur',
              'Counter': 'tekrarlar korunur, sıra kaybolur'}


def calibrate(sizes=(16, 256, 4096), budget=0.004):
    ctor = {'list': list, 'deque': deque, 'set': set, 'Counter': Counter}
    out = {}
    for kind, ops in _CAL_OPS.items():
        out[kind] = {}
        for op, stmt in ops.items():
            code = compile(stmt, '<cal>', 'exec')
            row = []
            for n in sizes:
                d = ctor[kind](range(n))
                env = {'d': d, 'x': n // 2 + 1, 'y': n // 2}
                count, t0 = 0, time.perf_counter()
                while True:
                    exec(code, env)
                    count += 1
                    el = time.perf_counter() - t0
                    if el > budget or count >= 20000:
                        break
                row.append(el / count)
            out[kind][op] = row
    return dict(sizes=list(sizes), cost=out, notes=_CAL_NOTES)


# --- Performance time machine: pull one function (and what it needs) out of a whole file.

def extract(src, fname):
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        return dict(found=False, reason=f'Dosya bu sürümde ayrıştırılamadı (satır {e.lineno}).')
    funcs = {n.name: n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
    if fname not in funcs:
        return dict(found=False, reason=f'`{fname}` bu sürümde yok.')
    target = funcs[fname]
    if isinstance(target, ast.AsyncFunctionDef):
        return dict(found=False, reason='async fonksiyonlar ölçülmez.')
    # Helpers defined in the same file and called by the function are taken along.
    need, todo = {fname}, [target]
    while todo:
        node = todo.pop()
        for sub in ast.walk(node):
            if isinstance(sub, ast.Name) and sub.id in funcs and sub.id not in need:
                need.add(sub.id); todo.append(funcs[sub.id])
    std = getattr(sys, 'stdlib_module_names', set())
    parts = []
    for n in tree.body:
        if isinstance(n, ast.Import) and all(a.name.split('.')[0] in std for a in n.names):
            parts.append(ast.get_source_segment(src, n))
        elif isinstance(n, ast.ImportFrom) and n.module and n.level == 0 and n.module.split('.')[0] in std:
            parts.append(ast.get_source_segment(src, n))
        elif isinstance(n, ast.Assign) and all(isinstance(t, ast.Name) for t in n.targets):
            try:
                ast.literal_eval(n.value)
                parts.append(ast.get_source_segment(src, n))
            except Exception:
                pass
        elif isinstance(n, ast.FunctionDef) and n.name in need:
            parts.append(ast.get_source_segment(src, n))
    code = '\n\n'.join(p for p in parts if p)
    params = [a.arg for a in target.args.args]
    if not 1 <= len(params) <= 3:
        return dict(found=False, reason='Fonksiyon 1–3 parametreli olmalı.')
    return dict(found=True, src=code + '\n', params=params, lines=len(code.splitlines()))


def validate_custom(raw, k):
    a = json.loads(raw) if isinstance(raw, str) else raw
    if not isinstance(a, list) or len(a) != k:
        raise ValueError(f'JSON dış listesi {k} parametre değeri içermeli. Örnek: [[1,2,3]]')
    if len(result(a)) > 30000:
        raise ValueError('Özel test girdisi en fazla 30.000 karakter olabilir.')
    return a


MAX_LAB_ITEMS = 400_000


def _lab_args(m):
    """Arguments for an experiment: explicit lists (worst-case hunter), the custom input or generated lists."""
    if m.get('args') is not None:
        a = m['args']
        if not isinstance(a, list) or len(a) != m['k']:
            raise ValueError(f'Girdi {m["k"]} parametre değeri içermeli.')
        if _size_of(a) > MAX_LAB_ITEMS:
            raise ValueError('Deney girdisi çok büyük.')
        return a
    q = m['queries']
    if isinstance(m.get('nq'), int):
        q = max(1, min(int(m['nq']), 100_000))
    if q == 'custom':
        return validate_custom(m['custom'], m['k'])
    seed = m['seed'] if isinstance(m.get('seed'), int) else m['n'] * 7 + 1
    return make_args(m['n'], m['k'], seed, m['scenario'], q)


def _shake(seed):
    """Stabilizer-style perturbation: random-sized live allocations move where the measured objects land."""
    if not isinstance(seed, int):
        return None
    rnd = random.Random(seed)
    return [bytearray(rnd.randrange(16, 4096)) for _ in range(rnd.randrange(1, 64))]


def dispatch(raw):
    try:
        return _dispatch(raw)
    except UserError as e:
        return result({'__error__': e.as_dict()})
    except ValueError as e:
        return result({'__error__': UserError(str(e)).as_dict()})


def _dispatch(raw):
    m = json.loads(raw)
    op = m['op']
    if op == 'analyze':
        return result(analyze(m['src']))
    if op == 'hwbench':
        return result(hardware_bench())
    if op == 'meta':
        return result(dict(version=VERSION, python=platform.python_version(), platform=sys.platform, timer='perf_counter', estimator='median', seedRule='n * 7 + 1', repeats=5))
    if op == 'verify':
        a = validate_custom(m['custom'], m['k'])
        return result(verify(m['src'], m['alt'], m['fname'], test_cases(m['k'], a, m['scenario'], m['queries'])))
    if op == 'trace':
        return result(trace(m['src'], m['fname'], validate_custom(m['custom'], m['k'])))
    if op == 'calibrate':
        return result(calibrate())
    if op == 'extract':
        return result(extract(m['src'], m['fname']))
    if op in ('bench', 'memory', 'profile', 'oplog'):
        args = _lab_args(m)
        if op == 'oplog':
            return result(oplog(m['src'], m['fname'], args, limit=max(10, min(int(m.get('limit', 400)), 2000)), synth=bool(m.get('synth'))))
        if op == 'memory':
            return result(dict(peak=memory(m['src'], m['fname'], args)))
        if op == 'profile':
            return result(profile(m['src'], m['fname'], args))
        try:
            repeats = max(1, min(int(m.get('repeats', 5)), 9))
            cap = float(m.get('cap', 0.5))
            ballast = _shake(m.get('shake'))
            try:
                return result(bench(m['src'], m['fname'], args, repeats=repeats, cap=cap, finding=m.get('finding'), target=m.get('target')))
            finally:
                del ballast
        except Exception as e:
            return result(dict(err=type(e).__name__ + ': ' + str(e)))
    raise ValueError('Bilinmeyen işlem')
