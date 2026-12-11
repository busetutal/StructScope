"""Phase 5: problem set support (local queue → deque, heap on a parameter copy, standalone alternatives)."""
import importlib.util
import json
import pathlib
import re
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('core', root / 'python' / 'core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)


def call(**m):
    return json.loads(core.dispatch(json.dumps(m)))


def problems():
    """Read the problem sources straight from js/problems.js so the tests follow the page."""
    text = (root / 'js' / 'problems.js').read_text(encoding='utf-8')
    return re.findall(r"src:`(.*?)`,input:(\[.*?\])\}", text, re.S)


class ProblemSet(unittest.TestCase):
    def test_every_problem_gets_a_finding_and_safe_ones_verify(self):
        items = problems()
        self.assertEqual(len(items), 8)
        for src, inp in items:
            a = call(op='analyze', src=src)
            self.assertEqual(a['mode'], 'run', src)
            self.assertTrue(a['findings'], src)
            k = len(a['P']['params'])
            for f in [f for f in a['findings'] if f['safe']]:
                r = call(op='verify', src=src, alt=f['altSrc'], fname=a['P']['fname'], k=k,
                         custom=json.loads(inp), scenario='random', queries='many')
                self.assertEqual(r['status'], 'same', (src, r))
                # The alternative must also run on its own, outside StructScope's namespace.
                ns = {}
                exec(compile(f['altSrc'], '<alt>', 'exec'), ns)
                self.assertTrue(callable(ns[a['P']['fname']]))

    def test_local_queue_becomes_deque(self):
        src = 'def f(a):\n    q = []\n    out = 0\n    for x in a:\n        q.append(x)\n        if len(q) > 3:\n            out += q.pop(0)\n    return out\n'
        f = call(op='analyze', src=src)['findings'][0]
        self.assertTrue(f['safe'])
        self.assertIn('q = deque()', f['altSrc'])
        self.assertIn('from collections import deque', f['altSrc'])

    def test_local_queue_with_index_access_rejected(self):
        src = 'def f(a):\n    q = []\n    for x in a:\n        q.append(x)\n        if q[-1] > 5:\n            q.pop(0)\n    return len(q)\n'
        f = call(op='analyze', src=src)['findings'][0]
        self.assertFalse(f['safe'])

    def test_heap_on_parameter_copy(self):
        src = 'def f(a):\n    a = list(a)\n    t = 0\n    while a:\n        m = min(a)\n        a.remove(m)\n        t += m\n    return t\n'
        f = call(op='analyze', src=src)['findings'][0]
        self.assertTrue(f['safe'], f.get('reason'))
        self.assertIn('heapq.heapify(a)', f['altSrc'])

    def test_counter_import_added(self):
        src = 'def f(a):\n    return [a.count(x) for x in a]\n'
        f = call(op='analyze', src=src)['findings'][0]
        self.assertIn('from collections import Counter', f['altSrc'])


if __name__ == '__main__':
    unittest.main()


class HardwareBench(unittest.TestCase):
    def test_fixed_tests_and_expected_gaps(self):
        r = call(op='hwbench')
        ids = [t['id'] for t in r['tests']]
        self.assertEqual(ids, ['list_member', 'set_member', 'list_queue', 'deque_queue', 'sort_ints', 'dict_build'])
        self.assertTrue(all(t['ms'] > 0 for t in r['tests']))
        ms = {t['id']: t['ms'] for t in r['tests']}
        # The data structure gap is much larger than any hardware difference.
        self.assertGreater(ms['list_member'] / ms['set_member'], 20)
        self.assertGreater(ms['list_queue'] / ms['deque_queue'], 10)
