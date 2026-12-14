"""StructScope command line scanner.

Runs the same static analysis as the browser app over Python, JavaScript, TypeScript and Java files,
without executing them. It only reports suggestions; it never changes the scanned files.
Files in other languages are read by scanners/index.js (one Node.js process for all of them), so they
need Node.js (node on PATH or --node). Python files need nothing but Python.

    python python/structscope_cli.py src/ app.py web/app.ts      # readable text
    python python/structscope_cli.py --lang python src/          # only .py files
    python python/structscope_cli.py --lang java src/            # only .java files
    python python/structscope_cli.py --format json src/          # machine readable
    python python/structscope_cli.py --format github src/        # GitHub Actions annotations
    python python/structscope_cli.py --stdin --stdin-name a.py   # scan an unsaved editor buffer
    python python/structscope_cli.py --only-certain src/         # skip "possible" list searches whose type is unknown

Exit code: 0 normally, 1 with --fail-on-findings when something was found, 2 on usage errors.
"""
import argparse
import ast
import fnmatch
import json
import os
import pathlib
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import core  # noqa: E402

# Short titles for reports outside the browser (the browser uses js/logic.js META).
KINDS = {
    'membership': ('Döngüde liste üyeliği', 'set', 'O(n) → ortalama O(1) / arama'),
    'pop0': ('Kuyruk başından çıkarma', 'deque', 'O(n) → O(1) / çıkarma'),
    'count': ('Tekrarlanan sayım', 'Counter', 'O(n × k) → O(n + k)'),
    'index': ('Tekrarlanan konum arama', 'dict', 'O(n) → ortalama O(1) / arama'),
    'insort': ('Ekle ve yeniden sırala', 'bisect.insort', 'O(n log n) → O(n) / ekleme'),
    'heap': ('En küçüğü bul ve çıkar', 'heapq', 'O(n) → O(log n) / çıkarma'),
    'slots': ('Çok sayıda küçük nesne', '__slots__', 'nesne başına daha az bellek'),
    'numpy': ('Sayısal döngü', 'numpy', 'Python döngüsü → vektörel işlem'),
    'strjoin': ('Döngüde metin birleştirme', 'str.join', 'O(n²) kopyalama riski → O(n)'),
    'nestedpair': ('İç içe döngüde çift arama', 'sözlük / küme ile tek geçiş', 'O(n²) → ortalama O(n)'),
    'sortinloop': ('Döngü içinde sıralama', 'döngü dışında bir kez sırala', 'O(k × n log n) → O(n log n)'),
    'aggloop': ('Döngüde tekrar hesaplanan min/max/sum', 'döngüden önce bir kez hesapla', 'O(n) / tur → bir kez O(n)'),
}
# Languages scanned by scanners/index.js under Node.js: id -> (file suffixes, skipped suffixes, label).
NODE_LANGUAGES = {
    'javascript': (('.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'), ('.min.js', '.d.ts', '.d.mts', '.d.cts'), 'JavaScript/TypeScript'),
    'java': (('.java',), (), 'Java'),
}
LANGUAGES = ('python',) + tuple(NODE_LANGUAGES)
_here = pathlib.Path(__file__).resolve().parent
# The repository keeps the scanners next to python/; the VS Code extension bundles them next to the CLI.
NODE_SCANNER = pathlib.Path(os.environ.get('STRUCTSCOPE_NODE_SCANNER') or next(
    (p for p in (_here.parent / 'scanners' / 'index.js', _here / 'scanners' / 'index.js') if p.exists()), _here.parent / 'scanners' / 'index.js'))
SKIP_DIRS = {'.git', '.hg', '.svn', '__pycache__', 'node_modules', '.venv', 'venv', 'env', '.tox', '.mypy_cache', 'build', 'dist', 'site-packages'}


def scan_source(src, path='<stdin>'):
    """Return (findings, error). Findings are plain dicts, ready for JSON."""
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        err = core.syntax_error(e, src)
        return [], dict(line=err.line or 1, message=str(err), hint=err.hint)
    out = []
    for f in core.static_scan(tree, src):
        title, alt, cx = KINDS.get(f['kind'], (f['kind'], '', ''))
        ex = (f.get('examples') or [{}])[0]
        out.append(dict(path=path, line=f['lineNos'][0], lines=f['lineNos'], kind=f['kind'], name=f['name'],
                        where=f.get('where'), title=title, alternative=alt, complexity=cx,
                        algorithm=f['kind'] in ('nestedpair', 'sortinloop', 'aggloop'),
                        before=ex.get('before', ''), after=ex.get('after') or f.get('hint') or '',
                        certain=f.get('confidence', 'kesin') == 'kesin'))
    return out, None


def language_of(name):
    low = str(name).lower()
    if low.endswith('.py'):
        return 'python'
    for lang, (suffixes, skipped, _) in NODE_LANGUAGES.items():
        if low.endswith(suffixes) and not low.endswith(skipped):
            return lang
    return None


def iter_files(paths, langs=LANGUAGES):
    for p in paths:
        path = pathlib.Path(p)
        if path.is_dir():
            for root, dirs, files in os.walk(path):
                dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith('.'))
                for name in sorted(files):
                    if language_of(name) in langs:
                        yield pathlib.Path(root, name)
        elif language_of(path.name) in langs and path.exists():
            yield path


def scan_node(sources, node='node'):
    """Scan [(path, src)] of the Node.js languages with scanners/index.js in one process. Returns {path: (findings, error)}."""
    if not sources:
        return {}
    labels = ', '.join(sorted({NODE_LANGUAGES[language_of(p)][2] for p, _ in sources}))
    exe = shutil.which(node) or (node if os.path.exists(node) else None)
    problem = None
    if not exe:
        problem = f'Node.js bulunamadı; {labels} taraması için Node.js kur veya --node ile yolunu ver.'
    elif not NODE_SCANNER.exists():
        problem = f'Tarayıcı bulunamadı: {NODE_SCANNER}'
    else:
        try:
            done = subprocess.run([exe, str(NODE_SCANNER)], input=json.dumps([dict(path=p, src=s, language=language_of(p)) for p, s in sources]),
                                  capture_output=True, text=True, encoding='utf-8', timeout=300)
            if done.returncode == 0:
                return {r['path']: (r['findings'], r['error']) for r in json.loads(done.stdout)['results']}
            problem = f'{labels} taraması başarısız: ' + (done.stderr.strip().splitlines() or ['bilinmeyen hata'])[-1]
        except (OSError, ValueError, subprocess.SubprocessError) as e:
            problem = f'{labels} taraması başarısız: {e}'
    return {p: ([], dict(line=1, message=problem, hint=None)) for p, _ in sources}


scan_javascript = scan_node  # earlier name


def excluded(path, patterns):
    s = path.as_posix()
    return any(fnmatch.fnmatch(s, pat) or fnmatch.fnmatch(path.name, pat) for pat in patterns)


def message(f):
    where = f" · {f['where']}" if f.get('where') and f['where'] != '<modül>' else ''
    head = f"{f['title']} → {f['alternative']} ({f['complexity']}). `{f['name']}`{where}"
    if f['algorithm']:
        head += ' · algoritma önerisi, otomatik uygulanmaz'
    if not f.get('certain', True):
        head += ' · olası: ' + (f.get('note') or 'türü koddan çıkarılamadı, liste ise geçerli').rstrip('.')
    return head


def _gh_escape(text, prop=False):
    text = str(text).replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
    return text.replace(':', '%3A').replace(',', '%2C') if prop else text


def github_annotation(f):
    body = message(f) + ('\nÖneri:\n' + f['after'] if f['after'] else '')
    props = f"file={_gh_escape(f['path'], True)},line={f['line']},title={_gh_escape('StructScope: ' + f['title'], True)}"
    return f"::warning {props}::{_gh_escape(body)}"


def markdown_summary(results, errors, scanned):
    total = sum(len(v) for v in results.values())
    md = ['## StructScope taraması', '']
    md.append(f'{scanned} dosya tarandı, **{total} öneri** bulundu. Kod çalıştırılmadı ve değiştirilmedi.' if total
              else f'{scanned} dosya tarandı, belirgin bir veri yapısı sorunu bulunamadı.')
    if total:
        md += ['', '| Dosya | Satır | Kalıp | Öneri |', '|---|---|---|---|']
        for path, fs in results.items():
            for f in fs:
                md.append(f"| `{path}` | {', '.join(map(str, f['lines']))} | {f['title']} | {f['alternative']} ({f['complexity']}) |")
        md += ['', 'Ölçüm ve davranış testi için fonksiyonu [StructScope](https://busetutal.github.io/StructScope/) sayfasına yapıştırabilirsin.']
    if errors:
        md += ['', '**Okunamayan dosyalar**', ''] + [f"- `{p}` satır {e['line']}: {e['message']}" for p, e in errors.items()]
    return '\n'.join(md) + '\n'


def main(argv=None):
    for stream in (sys.stdin, sys.stdout, sys.stderr):  # Windows pipes default to the ANSI code page
        try:
            stream.reconfigure(encoding='utf-8')
        except (AttributeError, ValueError):
            pass
    ap = argparse.ArgumentParser(prog='structscope', description='Python, JavaScript, TypeScript ve Java dosyalarında yavaş veri yapısı ve algoritma kalıplarını bulur (kodu çalıştırmaz, değiştirmez).')
    ap.add_argument('paths', nargs='*', help='Dosya veya klasörler')
    ap.add_argument('--format', choices=['text', 'json', 'github'], default='text')
    ap.add_argument('--summary', help='Markdown özetinin ekleneceği dosya (ör. $GITHUB_STEP_SUMMARY)')
    ap.add_argument('--exclude', action='append', default=[], help='Atlanacak dosya kalıbı (tekrarlanabilir), ör. "tests/*"')
    ap.add_argument('--fail-on-findings', action='store_true', help='Öneri bulunursa çıkış kodu 1 olur')
    ap.add_argument('--stdin', action='store_true', help='Kodu standart girdiden oku')
    ap.add_argument('--stdin-name', default='<stdin>', help='--stdin ile raporda görünecek dosya adı; uzantısı dili belirler (.js/.ts ise JavaScript, .java ise Java)')
    ap.add_argument('--lang', choices=('all',) + LANGUAGES, default='all', help='Taranacak diller (javascript, TypeScript dosyalarını da kapsar)')
    ap.add_argument('--node', default=os.environ.get('STRUCTSCOPE_NODE', 'node'), help='Python dışındaki diller (JavaScript/TypeScript, Java) için Node.js yolu')
    ap.add_argument('--only-certain', action='store_true',
                    help='Yalnızca kesin bulguları göster (türü koddan çıkarılamayan "olası" liste aramalarını atla)')
    ap.add_argument('--version', action='version', version='StructScope ' + core.VERSION)
    args = ap.parse_args(argv)
    if not args.paths and not args.stdin:
        ap.error('en az bir dosya/klasör ya da --stdin gerekli')

    results, errors, scanned = {}, {}, 0
    sources = []
    if args.stdin:
        sources.append((args.stdin_name, sys.stdin.read()))
    langs = LANGUAGES if args.lang == 'all' else (args.lang,)
    for path in iter_files(args.paths, langs):
        if not excluded(path, args.exclude):
            try:
                sources.append((path.as_posix(), path.read_text(encoding='utf-8')))
            except (OSError, UnicodeDecodeError) as e:
                errors[path.as_posix()] = dict(line=1, message=f'okunamadı: {e}', hint=None)
    js = scan_node([(n, s) for n, s in sources if language_of(n) in NODE_LANGUAGES], args.node)
    for name, src in sources:
        scanned += 1
        fs, err = js[name] if name in js else scan_source(src, name)
        if args.only_certain:
            fs = [f for f in fs if f.get('certain', True)]
        if err:
            errors[name] = err
        if fs:
            results[name] = fs

    findings = [f for fs in results.values() for f in fs]
    if args.format == 'json':
        print(json.dumps(dict(version=core.VERSION, scanned=scanned, findings=findings,
                              errors=[dict(path=p, **e) for p, e in errors.items()]), ensure_ascii=False, indent=2))
    elif args.format == 'github':
        for f in findings:
            print(github_annotation(f))
        for p, e in errors.items():
            print(f"::notice file={_gh_escape(p, True)},line={e['line']},title=StructScope::{_gh_escape('Dosya taranamadı: ' + e['message'])}")
        print(f'StructScope: {scanned} dosya tarandı, {len(findings)} öneri.')
    else:
        for f in findings:
            print(f"{f['path']}:{f['line']}: {message(f)}")
            if f['after']:
                print('    öneri: ' + f['after'].replace('\n', '\n           '))
        for p, e in errors.items():
            print(f"{p}:{e['line']}: taranamadı: {e['message']}")
        print(f'\n{scanned} dosya tarandı, {len(findings)} öneri.')
    if args.summary:
        with open(args.summary, 'a', encoding='utf-8') as fh:
            fh.write(markdown_summary(results, errors, scanned))
    return 1 if args.fail_on_findings and findings else 0


if __name__ == '__main__':
    sys.exit(main())
