// Pure helpers (no vscode import) so they can be unit-tested with plain node.

const SEVERITY = {warning: 1, information: 2, hint: 3};  // vscode.DiagnosticSeverity values

function pythonCandidates(configured, platform) {
  if (configured && configured.trim()) return [configured.trim()];
  return platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
}

function parseReport(stdout) {
  let data;
  try { data = JSON.parse(stdout); } catch (e) { throw new Error('StructScope çıktısı okunamadı: ' + String(stdout).slice(0, 200)); }
  if (!data || !Array.isArray(data.findings)) throw new Error('StructScope çıktısı beklenen biçimde değil.');
  return data;
}

function message(f) {
  const where = f.where && f.where !== '<modül>' ? ` · ${f.where}` : '';
  let m = `${f.title} → ${f.alternative} (${f.complexity}). \`${f.name}\`${where}`;
  if (f.algorithm) m += ' · algoritma önerisi, otomatik uygulanmaz';
  if (f.certain === false) m += ' · olası: ' + String(f.note || 'türü koddan çıkarılamadı, liste ise geçerli').replace(/\.$/, '');
  if (f.after) m += '\nÖneri:\n' + f.after;
  return m;
}

// Each finding becomes one diagnostic on its first line; other lines are attached as related lines.
function toDiagnostics(data, lineCount, severity = 'warning') {
  const clamp = n => Math.max(0, Math.min((lineCount || n) - 1, n - 1));
  const out = data.findings.map(f => ({
    line: clamp(f.line), message: message(f), code: f.kind, severity: SEVERITY[severity] || 1,
    related: (f.lines || []).filter(l => l !== f.line).map(clamp)
  }));
  for (const e of data.errors || []) out.push({line: clamp(e.line || 1), message: 'StructScope taranamadı: ' + e.message, code: 'syntax', severity: SEVERITY.information, related: []});
  return out;
}

module.exports = {pythonCandidates, parseReport, toDiagnostics, message, SEVERITY};
