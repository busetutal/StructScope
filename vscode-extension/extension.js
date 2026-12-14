const vscode = require('vscode');
const cp = require('child_process');
const path = require('path');
const {pythonCandidates, parseReport, toDiagnostics} = require('./lib/diagnostics');

const CLI = path.join(__dirname, 'python', 'structscope_cli.py');
// Languages other than Python run in the extension host itself (Node.js); no Python needed for them.
// VS Code language id -> [scanner language, setting that turns it on].
const NODE_LANGUAGES = {
  javascript: ['javascript', 'javascript'], javascriptreact: ['javascript', 'javascript'],
  typescript: ['javascript', 'javascript'], typescriptreact: ['javascript', 'javascript'],
  java: ['java', 'java']
};
let scanners = null;
const scanNode = (doc, language) => {
  scanners = scanners || require('./scanners/index.js');
  const {findings, error} = scanners.scanSource(doc.getText(), doc.fileName, language);
  return {findings, errors: error ? [error] : []};
};
let collection, output, workingPython = null;

function runCli(python, doc) {
  return new Promise((resolve, reject) => {
    const args = python === 'py' ? ['-3', CLI] : [CLI];
    const child = cp.execFile(python, [...args, '--format', 'json', '--stdin', '--stdin-name', doc.fileName],
      {env: {...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1'}, timeout: 20000, maxBuffer: 8 * 1024 * 1024},
      (err, stdout, stderr) => {
        if (err && !stdout) { err.stderr = stderr; return reject(err); }
        resolve(stdout);
      });
    child.stdin.end(doc.getText(), 'utf8');
  });
}

function show(doc, data, cfg, quiet) {
  const diags = toDiagnostics(data, doc.lineCount, cfg.get('severity')).map(d => {
    const range = doc.lineAt(d.line).range;
    const severity = [null, vscode.DiagnosticSeverity.Warning, vscode.DiagnosticSeverity.Information, vscode.DiagnosticSeverity.Hint][d.severity];
    const x = new vscode.Diagnostic(range, d.message, severity);
    x.source = 'StructScope';
    x.code = {value: d.code, target: vscode.Uri.parse('https://busetutal.github.io/StructScope/')};
    x.relatedInformation = d.related.map(l => new vscode.DiagnosticRelatedInformation(new vscode.Location(doc.uri, doc.lineAt(l).range), 'aynı kalıbın parçası'));
    return x;
  });
  collection.set(doc.uri, diags);
  if (!quiet) vscode.window.setStatusBarMessage(`StructScope: ${data.findings.length} öneri`, 4000);
}

async function scan(doc, {quiet = true} = {}) {
  if (!doc || doc.uri.scheme === 'git') return;
  const cfg = vscode.workspace.getConfiguration('structscope');
  if (NODE_LANGUAGES[doc.languageId]) {
    const [language, setting] = NODE_LANGUAGES[doc.languageId];
    if (cfg.get(setting) === false) return;
    try { show(doc, scanNode(doc, language), cfg, quiet); }
    catch (e) {
      output.appendLine(`[${new Date().toLocaleTimeString()}] ${doc.fileName}: ${e && (e.stack || e.message)}`);
      if (!quiet) vscode.window.showErrorMessage('StructScope bu dosyayı tarayamadı. Ayrıntılar StructScope çıktı panelinde.');
    }
    return;
  }
  if (doc.languageId !== 'python') return;
  const candidates = workingPython ? [workingPython] : pythonCandidates(cfg.get('pythonPath'), process.platform);
  let lastErr;
  for (const py of candidates) {
    try {
      const data = parseReport(await runCli(py, doc));
      workingPython = py;
      show(doc, data, cfg, quiet);
      return;
    } catch (e) { lastErr = e; if (e.code !== 'ENOENT') break; }
  }
  workingPython = null;
  output.appendLine(`[${new Date().toLocaleTimeString()}] ${doc.fileName}: ${lastErr && (lastErr.stderr || lastErr.message)}`);
  if (!quiet) {
    const pick = await vscode.window.showErrorMessage('StructScope çalıştırılamadı. Python 3 kurulu mu? Ayarlardan structscope.pythonPath ile yolu belirtebilirsin.', 'Ayarları aç', 'Ayrıntılar');
    if (pick === 'Ayarları aç') vscode.commands.executeCommand('workbench.action.openSettings', 'structscope.pythonPath');
    if (pick === 'Ayrıntılar') output.show();
  }
}

function activate(context) {
  collection = vscode.languages.createDiagnosticCollection('structscope');
  output = vscode.window.createOutputChannel('StructScope');
  const cfg = () => vscode.workspace.getConfiguration('structscope');
  context.subscriptions.push(collection, output,
    vscode.commands.registerCommand('structscope.scanFile', () => scan(vscode.window.activeTextEditor?.document, {quiet: false})),
    vscode.commands.registerCommand('structscope.clear', () => collection.clear()),
    vscode.commands.registerCommand('structscope.openWeb', () => vscode.env.openExternal(vscode.Uri.parse('https://busetutal.github.io/StructScope/'))),
    vscode.workspace.onDidSaveTextDocument(d => cfg().get('scanOnSave') && scan(d)),
    vscode.workspace.onDidOpenTextDocument(d => cfg().get('scanOnOpen') && scan(d)),
    vscode.workspace.onDidCloseTextDocument(d => collection.delete(d.uri)),
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('structscope.pythonPath')) workingPython = null; })
  );
  if (cfg().get('scanOnOpen')) vscode.workspace.textDocuments.forEach(d => scan(d));
}

function deactivate() {}

module.exports = {activate, deactivate};
