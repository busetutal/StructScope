// Runs the bundled CLI on the example file and checks the diagnostics mapping (no VS Code needed).
const assert = require('assert'), cp = require('child_process'), path = require('path'), fs = require('fs');
const {pythonCandidates, parseReport, toDiagnostics, SEVERITY} = require('../lib/diagnostics');

assert.deepEqual(pythonCandidates('', 'linux'), ['python3', 'python']);
assert.deepEqual(pythonCandidates('', 'win32'), ['python', 'py', 'python3']);
assert.deepEqual(pythonCandidates(' C:\\Py\\python.exe ', 'win32'), ['C:\\Py\\python.exe']);
assert.throws(() => parseReport('Traceback ...'), /okunamadı/);

const cli = path.join(__dirname, '..', 'python', 'structscope_cli.py');
const example = path.join(__dirname, '..', '..', 'examples', 'yavas_kod.py');
const src = fs.readFileSync(example, 'utf8');
const out = cp.execFileSync('python3', [cli, '--format', 'json', '--stdin', '--stdin-name', example], {input: src, encoding: 'utf8'});
const data = parseReport(out);
const diags = toDiagnostics(data, src.split('\n').length, 'information');
assert.equal(diags.length, 5);
assert.deepEqual(diags.map(d => d.line), [9, 17, 22, 30, 36]);  // 0-based
assert.ok(diags.every(d => d.severity === SEVERITY.information));
const pair = diags.find(d => d.code === 'nestedpair');
assert.deepEqual(pair.related, [23]);
assert.ok(pair.message.includes('Öneri:\ngorulen = {}'));

// Syntax errors become one information diagnostic instead of a crash
const bad = parseReport(cp.execFileSync('python3', [cli, '--format', 'json', '--stdin'], {input: 'def f(a:\n', encoding: 'utf8'}));
const bd = toDiagnostics(bad, 1);
assert.equal(bd.length, 1);
assert.equal(bd[0].code, 'syntax');
assert.equal(bd[0].line, 0);
console.log('VS Code extension diagnostics tests passed.');
