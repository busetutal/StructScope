"""Phase 4: algorithm pattern suggestions (advisory only, never transformed)."""
import importlib.util
import json
import pathlib
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('core', root / 'python' / 'core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)


def kinds(src):
    r = json.loads(core.dispatch(json.dumps({'op': 'analyze', 'src': src})))
    assert '__error__' not in r, r
    return r, [(f['kind'], f['name'], f.get('variant') or f.get('func')) for f in r['findings']]


PAIRSUM = ('def f(a, hedef):\n    r = []\n    for i in range(len(a)):\n        for j in range(i + 1, len(a)):\n'
           '            if a[i] + a[j] == hedef:\n                r.append((i, j))\n    return r\n')
DUP = ('def f(a):\n    for i in range(len(a)):\n        for j in range(i + 1, len(a)):\n'
       '            if a[i] == a[j]:\n                return True\n    return False\n')


class Algorithms(unittest.TestCase):
    def test_pair_sum(self):
        r, k = kinds(PAIRSUM)
        self.assertEqual(k, [('nestedpair', 'a', 'sum')])
        f = r['findings'][0]
        self.assertFalse(f['safe'])
        self.assertTrue(f['static'])
        self.assertEqual(f['lineNos'], [3, 4])
        compile(f['examples'][0]['after'], '<oneri>', 'exec')  # suggestion is valid Python

    def test_duplicate_search(self):
        r, k = kinds(DUP)
        self.assertEqual(k, [('nestedpair', 'a', 'equal')])
        compile(r['findings'][0]['examples'][0]['after'], '<oneri>', 'exec')

    def test_different_sequences_not_flagged(self):
        _, k = kinds('def f(a, b):\n    n = 0\n    for x in a:\n        for y in b:\n            n += x * y\n    return n\n')
        self.assertNotIn('nestedpair', [x[0] for x in k])

    def test_sort_in_loop(self):
        _, k = kinds('def f(a, qs):\n    out = []\n    for q in qs:\n        s = sorted(a)\n        out.append(s[q % len(s)])\n    return out\n')
        self.assertIn(('sortinloop', 'a', None), k)

    def test_append_then_sort_stays_insort(self):
        _, k = kinds('def f(a, b):\n    for x in b:\n        a.append(x)\n        a.sort()\n    return a\n')
        self.assertEqual([x[0] for x in k], ['insort'])

    def test_aggregate_in_loop(self):
        _, k = kinds('def f(a):\n    out = []\n    for x in a:\n        out.append(x / max(a))\n    return out\n')
        self.assertEqual(k, [('aggloop', 'a', 'max')])

    def test_mutated_aggregate_not_flagged(self):
        _, k = kinds('def f(a):\n    out = []\n    for x in list(a):\n        a.remove(x)\n        if a:\n            out.append(max(a))\n    return out\n')
        self.assertNotIn('aggloop', [x[0] for x in k])

    def test_static_mode_program(self):
        r, k = kinds('x = [int(t) for t in input().split()]\nfor i in range(len(x)):\n    for j in range(len(x)):\n'
                     '        if x[i] == x[j] and i != j:\n            print("tekrar")\n')
        self.assertEqual(r['mode'], 'static')
        self.assertEqual(k, [('nestedpair', 'x', 'equal')])

    def test_method_sort_in_loop(self):
        _, k = kinds('def f(a, qs):\n    out = []\n    for q in qs:\n        a.sort()\n        out.append(a[q % len(a)])\n    return out\n')
        self.assertIn(('sortinloop', 'a', None), k)

    def test_loop_variable_is_not_constant(self):
        _, k = kinds('def f(m):\n    out = []\n    for row in m:\n        out.append(sorted(row))\n        out.append(max(row))\n    return out\n')
        self.assertEqual(k, [])
        _, k = kinds('def f(m):\n    return [max(row) for row in m]\n')
        self.assertEqual(k, [])

    def test_aggregate_in_comprehension(self):
        _, k = kinds('def f(a):\n    return [x / max(a) for x in a]\n')
        self.assertEqual(k, [('aggloop', 'a', 'max')])

    def test_tuple_assigned_set_is_fast(self):
        _, k = kinds('def f(a):\n    out, seen = [], set()\n    for x in a:\n        if x not in seen:\n            seen.add(x)\n            out.append(x)\n    return out\n')
        self.assertNotIn('membership', [x[0] for x in k])

    def test_finance_fixture_still_clean(self):
        src = (root / 'tests' / 'fixtures' / 'etkilesimli_program.py').read_text(encoding='utf-8')
        r, k = kinds(src)
        self.assertEqual(k, [])


if __name__ == '__main__':
    unittest.main()
