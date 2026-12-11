"""Phase 2: line profile, grid arguments and timer-resolution aware measurement."""
import importlib.util
import json
import pathlib
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('core', root / 'python' / 'core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

MEMBER = 'def f(a, b):\n    s = []\n    for x in a:\n        if x in b:\n            s.append(x)\n    return s\n'


class Profile(unittest.TestCase):
    def test_hot_line_is_membership(self):
        p = core.profile(MEMBER, 'f', core.make_args(800, 2, 1))
        top = max(p['lines'], key=lambda l: l['share'])
        self.assertEqual(top['line'], 4)
        self.assertEqual(top['hits'], 800)
        self.assertAlmostEqual(sum(l['share'] for l in p['lines']), 1.0, places=6)
        self.assertFalse(p['partial'])

    def test_budget_stops_infinite_loop(self):
        p = core.profile('def f(a):\n    while True:\n        pass\n', 'f', [[]], budget=0.2)
        self.assertTrue(p['partial'])

    def test_error_reported(self):
        p = core.profile('def f(a):\n    return a[5]\n', 'f', [[]])
        self.assertIn('IndexError', p['error'])

    def test_dispatch_profile(self):
        r = json.loads(core.dispatch(json.dumps(dict(op='profile', src=MEMBER, fname='f', n=50, k=2, scenario='random', queries='many', custom=[[1], [1]]))))
        self.assertTrue(r['lines'])


class Grid(unittest.TestCase):
    def test_first_param_size(self):
        a, b = core.make_args(40, 2, 3, 'random', 7)
        self.assertEqual((len(a), len(b)), (7, 40))
        self.assertEqual(core.make_args(40, 1, 3, 'random', 7)[0].__len__(), 40)

    def test_dispatch_nq_and_repeats(self):
        r = json.loads(core.dispatch(json.dumps(dict(op='bench', src=MEMBER, fname='f', n=100, nq=10, k=2, scenario='random', queries='many', custom=[[1], [1]], repeats=3))))
        self.assertEqual(len(r['samples']), 3)


class Measurement(unittest.TestCase):
    def test_short_calls_repeated_inside_sample(self):
        r = core.bench('def f(a):\n    return len(a)\n', 'f', [[1, 2, 3]])
        self.assertGreater(r['inner'], 1)
        self.assertLessEqual(r['inner'], core.MAX_INNER)

    def test_copy_budget_limits_inner(self):
        r = core.bench('def f(a):\n    return 1\n', 'f', [list(range(100_000))])
        self.assertLessEqual(r['inner'] * 100_000, core.MAX_COPY_ITEMS)

    def test_input_still_fresh_each_call(self):
        # Each inner repetition must get its own copy: a consuming function would otherwise see [].
        src = 'def f(a):\n    t = 0\n    while a:\n        t += a.pop()\n    if t != 6:\n        raise ValueError(t)\n    return t\n'
        r = core.bench(src, 'f', [[1, 2, 3]])
        self.assertGreater(r['inner'], 1)


if __name__ == '__main__':
    unittest.main()
