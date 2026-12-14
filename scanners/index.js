// One entry point for every language that is scanned with Node.js (all except Python, which has
// python/structscope_cli.py). A new language only adds a row here: its scan.js exports
// scanSource(src, path) -> {findings, error} and the file extensions it reads.
//
//   require('./scanners').scanSource(src, 'App.java') -> {findings, error, language}
//   echo '[{"path":"a.ts","src":"..."}]' | node scanners/index.js   -> JSON on stdout
const path = require('path');

const LANGUAGES = [
  {id: 'javascript', label: 'JavaScript/TypeScript', module: '../javascript/scan.js', ext: /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx)$/i, skip: /\.(min\.js|d\.[cm]?ts)$/i},
  {id: 'java', label: 'Java', module: '../java/scan.js', ext: /\.java$/i, skip: null}
];
const loaded = {};
const scannerOf = lang => loaded[lang.id] || (loaded[lang.id] = require(path.join(__dirname, lang.module)));

function languageOf(file) {
  const name = String(file || '');
  const lang = LANGUAGES.find(l => l.ext.test(name) && !(l.skip && l.skip.test(name)));
  return lang ? lang.id : null;
}
function scanSource(src, file = '<stdin>', language = null) {
  const id = language || languageOf(file);
  const lang = LANGUAGES.find(l => l.id === id);
  if (!lang) return {findings: [], error: {line: 1, message: 'Bu dosya türü desteklenmiyor.', hint: null}, language: null};
  return {...scannerOf(lang).scanSource(src, file), language: lang.id};
}

module.exports = {LANGUAGES, languageOf, scanSource};

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => { input += d; });
  process.stdin.on('end', () => {
    const files = JSON.parse(input || '[]');
    const results = files.map(({path: p, src, language}) => ({path: p, ...scanSource(src, p, language)}));
    const versions = Object.fromEntries(LANGUAGES.map(l => [l.id, scannerOf(l).VERSION]));
    process.stdout.write(JSON.stringify({versions, results}));
  });
}
