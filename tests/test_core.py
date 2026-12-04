import importlib.util
import json
import pathlib
import unittest

path = pathlib.Path(__file__).resolve().parents[1] / 'python' / 'core.py'
spec = importlib.util.spec_from_file_location('core', path)
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

MEMBER = 'def f(a,b):\n    return [x for x in a if x in b]\n'
COUNT = 'def f(a):\n    return [a.count(x) for x in a]\n'
QUEUE = 'def f(a):\n    a = list(a)\n    s = 0\n    while a:\n        s += a.pop(0)\n    return s\n'

class CoreTests(unittest.TestCase):
    def candidate(self, src):
        f = core.analyze(src)['findings'][0]
        self.assertTrue(f['safe'],f)
        return f

    def test_equivalent_transformations(self):
        for src,k,custom in [(MEMBER,2,[[1,2,2],[2]]),(COUNT,1,[[1,2,1]]),(QUEUE,1,[[1,2,3]])]:
            with self.subTest(src=src):
                f=self.candidate(src)
                r=core.verify(src,f['altSrc'],'f',core.test_cases(k,custom,'random','many'))
                self.assertEqual(r['status'],'same',r)
                self.assertEqual(r['tested'],15)

    def test_input_mutation_rejected(self):
        src='def f(a):\n    a.pop(0)\n    return None\n'
        f=self.candidate(src)
        r=core.verify(src,f['altSrc'],'f',[('custom',[[1,2,3]])])
        self.assertEqual(r['field'],'args')

    def test_dict_values_checked(self):
        r=core.verify('def f(a):\n    return {"x":1}', 'def f(a):\n    return {"x":999}', 'f',[('x',[[1]])])
        self.assertEqual(r['status'],'diff')
        self.assertEqual(r['field'],'value')

    def test_nested_types_checked(self):
        self.assertFalse(core._same([{'v':1}],[{'v':True}]))
        self.assertFalse(core._same([1,2],(1,2)))
        self.assertFalse(core._same([1,2],[2,1]))

    def test_strings_and_comments_not_code(self):
        self.assertEqual(core.analyze('def f(a):\n    return "x in a; a.pop(0); a.count(1)"')['findings'],[])
        f=self.candidate('def f(a,b):\n    """x in b"""\n    return [x for x in a if x in b] # x in b')
        self.assertIn('x in b',f['altSrc'])

    def test_alias_and_mutation_conservative(self):
        for src in ['def f(a):\n    b=a\n    b.append(9)\n    return 9 in a', 'def f(a):\n    a.append(9)\n    return 9 in a']:
            self.assertFalse(core.analyze(src)['findings'][0]['safe'])

    def test_local_set(self):
        src='def f(a):\n    seen=[]\n    for x in a:\n        if x not in seen:\n            seen.append(x)\n    return len(seen)'
        f=self.candidate(src)
        self.assertEqual(core.verify(src,f['altSrc'],'f',[('x',[[1,2,1]])])['status'],'same')

    def test_stdout_checked(self):
        r=core.verify('def f(a):\n    print(1)','def f(a):\n    print(2)','f',[('x',[[]])])
        self.assertEqual(r['field'],'stdout')

    def test_unhashable_counterexample(self):
        f=self.candidate(MEMBER)
        r=core.verify(MEMBER,f['altSrc'],'f',[('nested',[[[1]],[[1]]])])
        self.assertEqual(r['field'],'error')

    def test_scenarios_repeatable_and_disjoint(self):
        for sc in ['random','repeated','unique','sorted','absent']:
            self.assertEqual(core.make_args(20,2,42,sc),core.make_args(20,2,42,sc))
        a,b=core.make_args(20,2,42,'absent')
        self.assertFalse(set(a)&set(b))
        a,b=core.make_args(20,2,42,'random','one')
        self.assertEqual((len(a),len(b)),(1,20))

    def test_timing_and_decomposition(self):
        f=self.candidate(MEMBER)
        r=core.bench(f['altSrc'],'f',[[1,2],[2]],finding=f)
        self.assertEqual(len(r['samples']),5)
        self.assertLessEqual(r['best'],r['t'])
        self.assertGreaterEqual(r['maximum'],r['t'])
        self.assertGreaterEqual(r['prepare'],0)
        self.assertGreaterEqual(r['body'],0)

    def test_trace_user_values_and_limit(self):
        t=core.trace(MEMBER,'f',[[71,22],[22]])
        self.assertTrue(any('71' in str(e['state']) for e in t['events']))
        self.assertTrue(any(e['event']=='return' for e in t['events']))
        t=core.trace('def f(a):\n    while True:\n        pass','f',[[]],limit=12)
        self.assertTrue(t['truncated'])
        self.assertEqual(len(t['events']),12)

    def test_dispatch_custom_scalar(self):
        src='def f(a,x):\n    return x in a'
        f=self.candidate(src)
        r=json.loads(core.dispatch(json.dumps(dict(op='bench',src=f['altSrc'],fname='f',n=3,k=2,scenario='custom',queries='custom',custom=[[1,2,3],2],finding=f))))
        self.assertNotIn('err',r)

if __name__=='__main__':
    unittest.main()
