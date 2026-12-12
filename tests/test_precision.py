"""Static scan precision: substring checks and constant collections are not list searches.

These cases come from scanning 50 popular open-source projects (see README, "Vaka çalışması").
"""
import ast
import importlib.util
import pathlib
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('core', root / 'python' / 'core.py')
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)


def scan(src):
    return [(f['kind'], f['name'], f.get('confidence')) for f in core.static_scan(ast.parse(src), src)]


class NotAListSearch(unittest.TestCase):
    def assertNone(self, src, kind='membership'):
        self.assertEqual([f for f in scan(src) if f[0] == kind], [], src)

    def test_substring_literal(self):
        self.assertNone('def f(lines):\n    for line in lines:\n        if "\\n" in line or ":" in line:\n            pass\n')

    def test_string_variable(self):
        self.assertNone('def f(items, raw):\n    text = raw.strip()\n    for x in items:\n        if x in text:\n            pass\n')

    def test_string_annotation(self):
        self.assertNone('def f(items, text: str):\n    for x in items:\n        if x in text:\n            pass\n')

    def test_set_and_dict_annotations(self):
        self.assertNone('def f(items, seen: set[str], table: "dict[str, int]"):\n'
                        '    for x in items:\n        if x in seen and x in table:\n            pass\n')

    def test_constant_names(self):
        self.assertNone('from tokens import OPENING_BRACKETS\n'
                        'def f(leaves):\n    for leaf in leaves:\n        if leaf.type in OPENING_BRACKETS or leaf in self.LIST_TYPES:\n            pass\n')

    def test_small_literal_tuple_never_grows(self):
        self.assertNone('def f(tokens):\n    allowed = ("a", "b", "c")\n    for t in tokens:\n        if t in allowed:\n            pass\n')

    def test_string_count_and_index(self):
        self.assertNone('def f(rows):\n    n = 0\n    for r in rows:\n        n += r.count("\\n")\n    return n\n', 'count')
        self.assertNone('def f(rows):\n    for r in rows:\n        i = r.index(":")\n', 'index')


class StillFound(unittest.TestCase):
    def test_growing_list_is_certain(self):
        found = scan('def f(reqs):\n    seen = []\n    for r in reqs:\n        if r not in seen:\n            seen.append(r)\n    return seen\n')
        self.assertIn(('membership', 'seen', 'kesin'), found)

    def test_list_annotation_is_certain(self):
        found = scan('def f(items, pool: list[int]):\n    for x in items:\n        if x in pool:\n            pass\n')
        self.assertIn(('membership', 'pool', 'kesin'), found)

    def test_self_list_attribute_is_certain(self):
        found = scan('class A:\n    def __init__(self):\n        self.names = []\n'
                     '    def add(self, xs):\n        for x in xs:\n            if x not in self.names:\n                self.names.append(x)\n')
        self.assertIn(('membership', 'self.names', 'kesin'), found)

    def test_unknown_parameter_is_possible(self):
        found = scan('def f(active, premium):\n    out = []\n    for u in active:\n        if u in premium:\n            out.append(u)\n    return out\n')
        self.assertIn(('membership', 'premium', 'olasi'), found)

    def test_mixed_list_or_set_annotation_stays(self):
        found = scan('def f(rows, idx: set[int] | list[int]):\n    for i in rows:\n        if i in idx:\n            pass\n')
        self.assertIn(('membership', 'idx', 'kesin'), found)

    def test_identifier_like_literal_keeps_finding(self):
        # 'admin' in roles may well be a list of role names
        found = scan('def f(users, roles):\n    for u in users:\n        if "admin" in roles:\n            pass\n')
        self.assertIn(('membership', 'roles', 'olasi'), found)

    def test_list_count_still_found(self):
        found = scan('def f(votes, names):\n    return [votes.count(n) for n in names]\n')
        self.assertIn('count', [k for k, _, _ in found])


if __name__ == '__main__':
    unittest.main()
