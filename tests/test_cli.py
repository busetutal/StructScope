"""Phase 4: command line scanner used by the GitHub Action and the VS Code extension."""
import io
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
CLI = root / 'python' / 'structscope_cli.py'
EXAMPLE = root / 'examples' / 'yavas_kod.py'


def run(*args, stdin=None):
    p = subprocess.run([sys.executable, str(CLI), *args], input=stdin, capture_output=True, text=True, encoding='utf-8')
    return p.returncode, p.stdout


class Cli(unittest.TestCase):
    def test_json_lists_every_pattern_in_example(self):
        code, out = run('--format', 'json', str(EXAMPLE))
        self.assertEqual(code, 0)
        data = json.loads(out)
        self.assertEqual(data['scanned'], 1)
        got = {(f['kind'], f['line']) for f in data['findings']}
        self.assertEqual(got, {('membership', 10), ('pop0', 18), ('nestedpair', 23), ('aggloop', 31), ('sortinloop', 37)})
        pair = next(f for f in data['findings'] if f['kind'] == 'nestedpair')
        self.assertIn('butce - eleman', pair['after'])  # uses the real target name
        self.assertTrue(pair['algorithm'])

    def test_github_annotations_are_single_line_and_escaped(self):
        code, out = run('--format', 'github', str(EXAMPLE))
        lines = [l for l in out.splitlines() if l.startswith('::warning')]
        self.assertEqual(len(lines), 5)
        self.assertTrue(all('file=' in l and ',line=' in l and 'title=StructScope%3A ' in l for l in lines))
        self.assertTrue(any('%0A' in l for l in lines))

    def test_fail_on_findings_and_summary(self):
        with tempfile.TemporaryDirectory() as d:
            summary = pathlib.Path(d, 'ozet.md')
            code, _ = run('--fail-on-findings', '--summary', str(summary), str(EXAMPLE))
            self.assertEqual(code, 1)
            md = summary.read_text(encoding='utf-8')
            self.assertIn('**5 öneri**', md)
            self.assertIn('| `', md)

    def test_clean_file_exit_zero(self):
        code, out = run('--fail-on-findings', '--stdin', '--stdin-name', 'temiz.py', stdin='def f(a):\n    return sum(a)\n')
        self.assertEqual(code, 0)
        self.assertIn('0 öneri', out)

    def test_syntax_error_is_reported_not_crashed(self):
        code, out = run('--format', 'json', '--stdin', stdin='def f(a:\n    pass\n')
        data = json.loads(out)
        self.assertEqual(code, 0)
        self.assertEqual(data['errors'][0]['line'], 1)
        self.assertIn('parantez', data['errors'][0]['message'])

    def test_directory_walk_and_exclude(self):
        code, out = run('--format', 'json', '--exclude', 'tests/*', str(root / 'examples'), str(root / 'tests' / 'fixtures'))
        data = json.loads(out)
        self.assertEqual(data['scanned'], 5)  # examples/yavas_kod.py, .js, YavasKod.java, zaman_makinesi/stok.py, fixture
        code, out = run('--format', 'json', '--exclude', '*fixtures*', str(root / 'examples'), str(root / 'tests' / 'fixtures'))
        self.assertEqual(json.loads(out)['scanned'], 4)
        code, out = run('--format', 'json', '--lang', 'python', str(root / 'examples'))
        self.assertEqual(json.loads(out)['scanned'], 2)

    @unittest.skipUnless(shutil.which('node'), 'Node.js gerekli')
    def test_javascript_and_typescript(self):
        code, out = run('--format', 'json', '--lang', 'javascript', str(root / 'examples'))
        data = json.loads(out)
        self.assertEqual([f['kind'] for f in data['findings']], ['js_lookup', 'js_includes', 'js_spread'])
        self.assertTrue(all(f['path'].endswith('yavas_kod.js') and f['title'] and f['after'] for f in data['findings']))
        ts = 'interface K { id: number }\nexport function f(a: number[], b: K[]): (K | undefined)[] {\n  return a.map(x => b.find(k => k.id === x));\n}\n'
        code, out = run('--format', 'json', '--stdin', '--stdin-name', 'web/a.ts', stdin=ts)
        f = json.loads(out)['findings'][0]
        self.assertEqual((f['kind'], f['line'], f['language']), ('js_lookup', 3, 'typescript'))
        code, out = run('--format', 'github', '--stdin', '--stdin-name', 'b.js', stdin='function f( {')
        self.assertIn('::notice file=b.js,line=1', out)
        with tempfile.TemporaryDirectory() as d:
            for name in ('x.min.js', 'types.d.ts', 'ok.mjs'):
                pathlib.Path(d, name).write_text('for (const x of a) if (b.includes(x)) n++;', encoding='utf-8')
            data = json.loads(run('--format', 'json', d)[1])
            self.assertEqual((data['scanned'], len(data['findings'])), (1, 1))

    @unittest.skipUnless(shutil.which('node'), 'Node.js gerekli')
    def test_java(self):
        code, out = run('--format', 'json', '--lang', 'java', str(root / 'examples'))
        data = json.loads(out)
        self.assertEqual(data['scanned'], 1)
        got = [(f['kind'], f['line'], f['certain'], f['language']) for f in data['findings']]
        self.assertEqual(got, [('java_lookup', 11, True, 'java'), ('java_contains', 12, True, 'java'),
                               ('java_remove0', 24, True, 'java'), ('java_strconcat', 36, True, 'java')])
        self.assertTrue(all(f['title'] and f['alternative'] and f['after'] for f in data['findings']))
        # A receiver declared as Collection may already be a Set: reported as possible, hidden by --only-certain.
        src = 'class C {\n  int f(java.util.Collection<String> c, java.util.List<String> l) {\n    int n = 0;\n    for (String x : l) if (c.contains(x)) n++;\n    return n;\n  }\n}\n'
        f = json.loads(run('--format', 'json', '--stdin', '--stdin-name', 'C.java', stdin=src)[1])['findings'][0]
        self.assertEqual((f['kind'], f['certain']), ('java_contains', False))
        self.assertIn('Collection<String>', f['note'])
        self.assertIn('olası', run('--stdin', '--stdin-name', 'C.java', stdin=src)[1])
        self.assertEqual(json.loads(run('--format', 'json', '--only-certain', '--stdin', '--stdin-name', 'C.java', stdin=src)[1])['findings'], [])
        code, out = run('--format', 'github', '--stdin', '--stdin-name', 'Bozuk.java', stdin='class A { void f() { ')
        self.assertIn('::notice file=Bozuk.java,line=1', out)

    def test_missing_node(self):
        code, out = run('--format', 'json', '--node', '/yok/node', str(root / 'examples' / 'yavas_kod.js'))
        data = json.loads(out)
        self.assertEqual(code, 0)
        self.assertIn('Node.js bulunamadı', data['errors'][0]['message'])


    def test_only_certain_hides_possible_list_searches(self):
        src = 'def f(a, b):\n    seen = []\n    for x in a:\n        if x in b and x not in seen:\n            seen.append(x)\n'
        code, out = run('--format', 'json', '--stdin', stdin=src)
        names = {f['name']: f['certain'] for f in json.loads(out)['findings'] if f['kind'] == 'membership'}
        self.assertEqual(names, {'b': False, 'seen': True})
        code, out = run('--format', 'json', '--stdin', '--only-certain', stdin=src)
        self.assertEqual([f['name'] for f in json.loads(out)['findings']], ['seen'])


if __name__ == '__main__':
    unittest.main()
