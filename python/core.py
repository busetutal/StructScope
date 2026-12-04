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

VERSION = '2.0.0'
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
    allowed = (ast.FunctionDef, ast.Import, ast.ImportFrom)
    if any(not isinstance(n, allowed) for n in tree.body):
        raise ValueError('Üst seviyede yalnızca import ve fonksiyon tanımları kullanın.')
    if any(isinstance(n, (ast.Global, ast.Nonlocal, ast.Yield, ast.YieldFrom, ast.Await)) for n in ast.walk(fn)):
        raise ValueError('Global/nonlocal durum ve generator fonksiyonlar desteklenmiyor.')
    return tree, fn, params


def _name(node, name):
    return isinstance(node, ast.Name) and node.id == name


def analyze(src):
    tree, fn, params = parse_source(src)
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
        if name not in params and not local_set:
            reason = 'Bu sürüm deque/Counter dönüşümünde doğrudan parametreyi destekliyor.'
        if local_set and not (isinstance(assign.value, ast.List) and not assign.value.elts):
            reason = 'Yerel koleksiyon doğrudan boş liste olarak tanımlanmalı.'
        # Reject aliases, unknown calls, reassignment and operations not known to preserve semantics.
        for n in ast.walk(fn):
            if not _name(n, name):
                continue
            p = parents.get(n)
            if isinstance(n.ctx, ast.Store):
                if not (local_set and p is assign) and not (queue_copy and p is first):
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
            if isinstance(p, ast.Attribute) and isinstance(parents.get(p), ast.Call):
                call = parents[p]
                if local_set and p.attr == 'append' and len(call.args) == 1:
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
                if queue_copy and n.lineno == first.lineno:
                    n.value.func.id = 'deque'
                return n

        newfn = Rewrite().visit(newfn)
        if queue_copy:
            f.update(prepConstructor='deque', prepDest=name, prepIndex=offset)
        elif not local_set:
            constructor = {'membership': 'set', 'count': 'Counter', 'pop0': 'deque'}[kind]
            dest = name if kind == 'pop0' else prefix
            prep = ast.parse(f'{dest} = {constructor}({name})').body[0]
            idx = 1 if isinstance(newfn.body[0], ast.Expr) and isinstance(newfn.body[0].value, ast.Constant) and isinstance(newfn.body[0].value.value, str) else 0
            newfn.body.insert(idx, prep)
            f.update(prepConstructor=constructor, prepDest=dest, prepIndex=idx)
        ast.fix_missing_locations(newtree)
        # AST visitor mutates the function object already present in newtree.
        f.update(safe=True, altSrc=ast.unparse(newtree),
                 reason='Yapısal aday. Eşdeğerlik yalnızca çalıştırılan testlerle değerlendirilecek.')
        findings.append(f)
    return dict(P=dict(fname=fn.name, params=params, lines=src.splitlines()), findings=findings)


def _load(src, fname, prepared=None):
    ns = {'__name__': '__structscope__', 'deque': deque, 'Counter': Counter}
    if prepared is not None:
        ns['__sc_prepared'] = prepared
    exec(compile(src, '<StructScope>', 'exec'), ns)
    return ns[fname]


def _same(a, b):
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


def make_args(n, k, seed, scenario='random', queries='many'):
    rnd = random.Random(seed)
    values = []
    for p in range(k):
        size = 1 if queries == 'one' and k > 1 and p == 0 else n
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


def _measure(fn, args, repeats, cap):
    def call():
        a = copy.deepcopy(args)
        out = LimitedOutput()
        with contextlib.redirect_stdout(out):
            start = time.perf_counter()
            fn(*a)
            return time.perf_counter() - start
    warm = call()
    if warm > cap:
        return dict(t=warm, best=warm, maximum=warm, spread=0, samples=[warm], over=True)
    samples = []
    for _ in range(repeats):
        gc.collect()
        samples.append(call())
    med = statistics.median(samples)
    return dict(t=med, best=min(samples), maximum=max(samples),
                spread=(max(samples) - min(samples)) / max(med, 1e-12), samples=samples, over=False)


def bench(src, fname, args, repeats=5, cap=0.5, finding=None):
    fn = _load(src, fname)
    r = _measure(fn, args, repeats, cap)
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


def validate_custom(raw, k):
    a = json.loads(raw) if isinstance(raw, str) else raw
    if not isinstance(a, list) or len(a) != k:
        raise ValueError(f'JSON dış listesi {k} parametre değeri içermeli. Örnek: [[1,2,3]]')
    if len(result(a)) > 30000:
        raise ValueError('Özel test girdisi en fazla 30.000 karakter olabilir.')
    return a


def dispatch(raw):
    m = json.loads(raw)
    op = m['op']
    if op == 'analyze':
        return result(analyze(m['src']))
    if op == 'meta':
        return result(dict(version=VERSION, python=platform.python_version(), platform=sys.platform, timer='perf_counter', estimator='median', seedRule='n * 7 + 1', repeats=5))
    if op == 'verify':
        a = validate_custom(m['custom'], m['k'])
        return result(verify(m['src'], m['alt'], m['fname'], test_cases(m['k'], a, m['scenario'], m['queries'])))
    if op == 'trace':
        return result(trace(m['src'], m['fname'], validate_custom(m['custom'], m['k'])))
    if op in ('bench', 'memory'):
        args = validate_custom(m['custom'], m['k']) if m['queries'] == 'custom' else make_args(m['n'], m['k'], m['n'] * 7 + 1, m['scenario'], m['queries'])
        if op == 'memory':
            return result(dict(peak=memory(m['src'], m['fname'], args)))
        try:
            return result(bench(m['src'], m['fname'], args, finding=m.get('finding')))
        except Exception as e:
            return result(dict(err=type(e).__name__ + ': ' + str(e)))
    raise ValueError('Bilinmeyen işlem')
