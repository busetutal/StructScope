// Activates extension.js against a minimal fake `vscode` module and scans the example file.
const Module = require('module'), path = require('path'), fs = require('fs'), assert = require('assert');
const handlers = {}, commands = {}, sets = new Map();
const config = {pythonPath: '', scanOnSave: true, scanOnOpen: false, severity: 'warning'};
const example = path.join(__dirname, '..', '..', 'examples', 'yavas_kod.py');
const text = fs.readFileSync(example, 'utf8'), lines = text.split('\n');
const doc = {languageId: 'python', fileName: example, uri: {scheme: 'file', fsPath: example, toString: () => example},
  getText: () => text, lineCount: lines.length, lineAt: i => ({range: {line: i, text: lines[i]}})};
const fake = {
  DiagnosticSeverity: {Error: 0, Warning: 1, Information: 2, Hint: 3},
  Diagnostic: class { constructor(range, message, severity) { Object.assign(this, {range, message, severity}); } },
  DiagnosticRelatedInformation: class { constructor(location, message) { Object.assign(this, {location, message}); } },
  Location: class { constructor(uri, range) { Object.assign(this, {uri, range}); } },
  Uri: {parse: s => ({toString: () => s})},
  languages: {createDiagnosticCollection: () => ({set: (u, d) => sets.set(u.fsPath, d), delete: u => sets.delete(u.fsPath), clear: () => sets.clear(), dispose() {}})},
  window: {createOutputChannel: () => ({appendLine: l => console.error('output:', l), show() {}, dispose() {}}), setStatusBarMessage() {}, showErrorMessage: async m => { throw new Error(m); }, activeTextEditor: {document: doc}},
  commands: {registerCommand: (id, fn) => (commands[id] = fn, {dispose() {}}), executeCommand() {}},
  env: {openExternal() {}},
  workspace: {getConfiguration: () => ({get: k => config[k]}), textDocuments: [doc],
    onDidSaveTextDocument: f => (handlers.save = f, {dispose() {}}), onDidOpenTextDocument: f => (handlers.open = f, {dispose() {}}),
    onDidCloseTextDocument: f => (handlers.close = f, {dispose() {}}), onDidChangeConfiguration: f => ({dispose() {}})}
};
const load = Module._load;
Module._load = function (req, ...rest) { return req === 'vscode' ? fake : load.call(this, req, ...rest); };
const ext = require('../extension');
(async () => {
  const ctx = {subscriptions: []};
  ext.activate(ctx);
  assert.deepEqual(Object.keys(commands).sort(), ['structscope.clear', 'structscope.openWeb', 'structscope.scanFile']);
  await commands['structscope.scanFile']();
  const d = sets.get(example);
  assert.equal(d.length, 5);
  assert.ok(d.every(x => x.source === 'StructScope' && x.severity === 1));
  assert.equal(d.find(x => x.code.value === 'nestedpair').relatedInformation.length, 1);
  handlers.close(doc);
  assert.equal(sets.size, 0);
  config.severity = 'hint';
  await handlers.save(doc);
  assert.ok(sets.get(example).every(x => x.severity === 3));
  console.log('VS Code extension activation (mock) tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
