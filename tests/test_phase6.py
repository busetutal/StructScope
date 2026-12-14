"""Phase 6 laboratory: operation recording, repeated work, synthesis, calibration, extraction, explicit args."""
import importlib.util
import json
import pathlib
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('core', root / 'python' / 'core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)


def call(**m):
    return json.loads(core.dispatch(json.dumps(m)))


MEMBER = '''def ortak(a, b):
    sonuc = []
    for x in a:
        if x in b and x not in sonuc:
            sonuc.append(x)
    return sonuc
'''


class OpLog(unittest.TestCase):
    def test_records_named_structures_and_costs(self):
        r = call(op='oplog', src=MEMBER, fname='ortak', k=2, queries='custom', scenario='random', custom=[[1, 2, 3], [3, 4]])
        self.assertIsNone(r['error'])
        self.assertEqual(set(r['structs']), {'a', 'b', 'sonuc'})
        hits = [e for e in r['ops'] if e['s'] == 'b' and e['op'] == 'in']
        self.assertEqual([e['cmp'] for e in hits], [2, 2, 1])  # 1 and 2 are missing (2 compares), 3 is first
        self.assertEqual(r['structs']['b']['totals']['compare'], 5)

    def test_pop0_shift_and_deque(self):
        src = 'def f(a):\n    t = 0\n    while a:\n        t += a.pop(0)\n    return t\n'
        r = call(op='oplog', src=src, fname='f', k=1, queries='custom', scenario='random', custom=[[1, 2, 3, 4]])
        self.assertEqual(r['structs']['a']['totals']['shift'], 6)
        alt = 'from collections import deque\ndef f(a):\n    q = deque(a)\n    t = 0\n    while q:\n        t += q.popleft()\n    return t\n'
        r = call(op='oplog', src=alt, fname='f', k=1, queries='custom', scenario='random', custom=[[1, 2, 3, 4]])
        dq = [l for l, s in r['structs'].items() if s['type'] == 'deque'][0]
        self.assertEqual(r['structs'][dq]['totals']['shift'], 0)
        self.assertEqual(r['structs'][dq]['name'], 'q')

    def test_redundant_scans_and_memo(self):
        r = call(op='oplog', src=MEMBER, fname='ortak', k=2, n=100, queries='many', scenario='random')
        top = r['redundant'][0]
        self.assertEqual((top['struct'], top['op'], top['line'], top['unchanged']), ('b', 'in', 4, True))
        fib = 'def f(a):\n    def g(n):\n        return n if n < 2 else g(n - 1) + g(n - 2)\n    return [g(x % 12) for x in a]\n'
        r = call(op='oplog', src=fib, fname='f', k=1, n=10, queries='many', scenario='random')
        self.assertEqual(r['memo'][0]['func'], 'g')

    def test_synthesis_replays_identically(self):
        src = 'def f(a):\n    seen = []\n    best = 0\n    for x in a:\n        seen.append(x)\n        best = max(best, seen.count(x))\n    return best\n'
        r = call(op='oplog', src=src, fname='f', k=1, n=200, queries='many', scenario='repeated', synth=True)
        s = r['synth']
        self.assertEqual([p['id'] for p in s['parts']], ['counter'])
        self.assertTrue(s['same'])
        self.assertIn('def count', s['code'])
        self.assertNotIn('def index', s['code'])
        q = 'def f(a):\n    acc = []\n    out = []\n    for x in a:\n        acc.append(x)\n        out.append(sum(acc) + min(acc))\n    return out\n'
        s = call(op='oplog', src=q, fname='f', k=1, n=200, queries='many', scenario='random', synth=True)['synth']
        self.assertEqual(sorted(p['id'] for p in s['parts']), ['heap', 'total'])
        self.assertTrue(s['same'])

    def test_set_table_sizes(self):
        self.assertEqual([core._set_table(n) for n in (0, 4, 5, 18, 19)], [8, 8, 32, 32, 128])


class Lab(unittest.TestCase):
    def test_explicit_args_seed_and_shake(self):
        r = call(op='bench', src=MEMBER, fname='ortak', k=2, n=0, queries='many', scenario='random', args=[[1, 2], [2]], repeats=1, shake=4)
        self.assertGreater(r['t'], 0)
        with self.assertRaises(Exception):
            core._lab_args({'args': [[1]], 'k': 2})
        a = core._lab_args({'n': 50, 'k': 1, 'queries': 'many', 'scenario': 'random', 'seed': 3})
        self.assertEqual(a, core._lab_args({'n': 50, 'k': 1, 'queries': 'many', 'scenario': 'random', 'seed': 3}))

    def test_calibrate_shape(self):
        c = call(op='calibrate')
        self.assertEqual(c['sizes'], [16, 256, 4096])
        self.assertEqual(len(c['cost']['list']['in']), 3)
        self.assertGreater(c['cost']['list']['in'][2], c['cost']['set']['in'][2])

    def test_extract(self):
        src = 'import os\nimport requests\nLIMIT = 3\n\ndef yard(x):\n    return x + LIMIT\n\ndef f(a):\n    return [yard(v) for v in a]\n\ndef baska():\n    pass\n'
        r = call(op='extract', src=src, fname='f')
        self.assertTrue(r['found'])
        self.assertIn('def yard', r['src']); self.assertIn('LIMIT = 3', r['src']); self.assertIn('import os', r['src'])
        self.assertNotIn('requests', r['src']); self.assertNotIn('baska', r['src'])
        self.assertFalse(call(op='extract', src='def g(): pass', fname='f')['found'])
        self.assertFalse(call(op='extract', src='def f(:', fname='f')['found'])

    def test_demo_history_file(self):
        p = root / 'examples' / 'zaman_makinesi' / 'stok.py'
        r = call(op='extract', src=p.read_text(encoding='utf-8'), fname='eksik_urunler')
        self.assertTrue(r['found'])
        self.assertGreater(call(op='bench', src=r['src'], fname='eksik_urunler', k=2, n=200, queries='many', scenario='random', repeats=1)['t'], 0)


if __name__ == '__main__':
    unittest.main()
