"""Phase 1: new transformation families, static mode and friendly errors."""
import importlib.util
import json
import pathlib
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('core', root / 'python' / 'core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

INDEX = 'def f(data):\n    out = []\n    for x in data:\n        out.append(data.index(x))\n    return out\n'
INSORT = 'def f(data):\n    s = []\n    for x in data:\n        s.append(x)\n        s.sort()\n    return s\n'
HEAP = 'def f(data):\n    q = list(data)\n    out = []\n    while q:\n        m = min(q)\n        q.remove(m)\n        out.append(m)\n    return out\n'
SLOTS = ('class P:\n    def __init__(self, x, y):\n        self.x = x\n        self.y = y\n\n'
         'def f(data):\n    ps = [P(v, v * 2) for v in data]\n    return sum(p.x + p.y for p in ps)\n')
NUMPY = 'def f(data):\n    t = 0\n    for x in data:\n        t += x * x\n    return t\n'


def finding(src, kind):
    return next(f for f in core.analyze(src)['findings'] if f['kind'] == kind)


class NewFamilies(unittest.TestCase):
    def check(self, src, kind, needle):
        f = finding(src, kind)
        self.assertTrue(f['safe'], f)
        self.assertIn(needle, f['altSrc'])
        r = core.verify(src, f['altSrc'], 'f', core.test_cases(1, [[5, 1, 4, 1, 3]], 'random', 'many'))
        self.assertEqual(r['status'], 'same', r)
        return f

    def test_index_to_dict(self):
        f = self.check(INDEX, 'index', 'setdefault')
        self.assertTrue(f['inLoop'])

    def test_index_missing_value_keeps_value_error(self):
        src = 'def f(a, b):\n    return [a.index(x) for x in b]\n'
        f = finding(src, 'index')
        r = core.verify(src, f['altSrc'], 'f', [('eksik', [[1, 2], [3]])])
        self.assertEqual(r['status'], 'inconclusive')  # both raise the same ValueError

    def test_index_rejected_when_list_mutates(self):
        src = 'def f(a):\n    for x in [1, 2]:\n        a.append(x)\n        a.index(x)\n    return a\n'
        self.assertFalse(finding(src, 'index')['safe'])

    def test_insort(self):
        self.check(INSORT, 'insort', 'bisect.insort')

    def test_insort_unsorted_param_caught(self):
        src = 'def f(a):\n    a.append(0)\n    a.sort()\n    return a\n'
        f = finding(src, 'insort')
        r = core.verify(src, f['altSrc'], 'f', [('sırasız', [[3, 1, 2]])])
        self.assertEqual(r['status'], 'diff')

    def test_heap(self):
        f = self.check(HEAP, 'heap', 'heapq.heappop')
        self.assertIn('heapq.heapify(q)', f['altSrc'])

    def test_heap_rejected_when_order_used(self):
        src = 'def f(data):\n    q = list(data)\n    m = min(q)\n    q.remove(m)\n    return q\n'
        self.assertFalse(finding(src, 'heap')['safe'])

    def test_slots(self):
        f = self.check(SLOTS, 'slots', "__slots__ = ('x', 'y')")
        self.assertEqual(f['attrs'], ['x', 'y'])
        mem_o = core.memory(SLOTS, 'f', [list(range(2000))])
        mem_a = core.memory(f['altSrc'], 'f', [list(range(2000))])
        self.assertLess(mem_a, mem_o)

    def test_slots_rejected_for_dynamic_attribute(self):
        src = 'class P:\n    def __init__(self, x):\n        self.x = x\n\ndef f(data):\n    p = P(1)\n    p.extra = 2\n    return p.x\n'
        self.assertFalse(finding(src, 'slots')['safe'])

    def test_instances_compared_by_fields(self):
        f = finding(SLOTS.replace('return sum(p.x + p.y for p in ps)', 'return ps'), 'slots')
        r = core.verify(SLOTS.replace('return sum(p.x + p.y for p in ps)', 'return ps'), f['altSrc'], 'f', [('x', [[1, 2]])])
        self.assertEqual(r['status'], 'same', r)

    def test_numpy_is_advice_only(self):
        f = finding(NUMPY, 'numpy')
        self.assertFalse(f['safe'])
        self.assertIn('np.asarray(data)', f['hint'])


class StaticMode(unittest.TestCase):
    def test_interactive_program(self):
        src = (root / 'tests' / 'fixtures' / 'etkilesimli_program.py').read_text(encoding='utf-8')
        a = core.analyze(src)
        self.assertEqual(a['mode'], 'static')
        self.assertIn('input()', a['modeReason'])
        self.assertIn('__main__', a['modeReason'])
        self.assertEqual(a['P']['classes'], 1)
        # Literal list membership and dict building are not reported as problems.
        self.assertEqual(a['findings'], [])

    def test_static_suggestions_on_methods(self):
        src = ('class S:\n    def __init__(self):\n        self.q = []\n        self.seen = []\n'
               '    def run(self, items):\n        out = ""\n        for x in items:\n            if x in self.seen:\n                continue\n'
               '            out += str(x)\n        while self.q:\n            self.q.pop(0)\n        return out\n')
        a = core.analyze(src)
        self.assertEqual(a['mode'], 'static')
        kinds = {(f['kind'], f['name']) for f in a['findings']}
        self.assertEqual(kinds, {('membership', 'self.seen'), ('strjoin', 'out'), ('pop0', 'self.q')})
        self.assertTrue(all(f['examples'] for f in a['findings']))

    def test_known_sets_not_reported(self):
        src = 'class S:\n    def __init__(self):\n        self.seen = set()\n    def run(self, items):\n        return [x for x in items if x in self.seen]\n'
        self.assertEqual(core.analyze(src)['findings'], [])

    def test_top_level_script(self):
        src = 'data = [3, 1, 2]\nfor x in data:\n    print(data.count(x))\n'
        a = core.analyze(src)
        self.assertEqual(a['mode'], 'static')
        self.assertEqual([f['kind'] for f in a['findings']], ['count'])


class FriendlyErrors(unittest.TestCase):
    def test_truncated_code(self):
        src = 'class A:\n    def f(self):\n        x = self.al("Gelir'
        r = json.loads(core.dispatch(json.dumps({'op': 'analyze', 'src': src})))
        e = r['__error__']
        self.assertEqual(e['line'], 3)
        self.assertIn('Satır 3', e['message'])
        self.assertIn('tırnak', e['message'])
        self.assertIn('yarıda kesilmiş', e['hint'])
        self.assertNotIn('Traceback', json.dumps(r))

    def test_missing_colon(self):
        e = json.loads(core.dispatch(json.dumps({'op': 'analyze', 'src': 'def f(a)\n    return a\n'})))['__error__']
        self.assertIn('iki nokta', e['message'])
        self.assertIsNone(e['hint'])

    def test_empty(self):
        e = json.loads(core.dispatch(json.dumps({'op': 'analyze', 'src': '  '})))['__error__']
        self.assertIn('boş', e['message'])

    def test_bad_custom_input_is_user_error(self):
        r = json.loads(core.dispatch(json.dumps(dict(op='trace', src='def f(a):\n    return a', fname='f', k=1, custom=[1, 2]))))
        self.assertIn('__error__', r)


if __name__ == '__main__':
    unittest.main()
