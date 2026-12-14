// Bundles the analyzers from ../python, ../javascript, ../java and ../scanners so the extension works without the rest of the repository.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), ext = path.join(__dirname, '..');
const copy = (from, to, files) => {
  fs.mkdirSync(to, {recursive: true});
  for (const f of files) fs.copyFileSync(path.join(from, f), path.join(to, f));
  console.log('kopyalandı:', to);
};
copy(path.join(root, 'python'), path.join(ext, 'python'), ['core.py', 'structscope_cli.py']);
copy(path.join(root, 'javascript'), path.join(ext, 'javascript'), ['core.js', 'scan.js']);
copy(path.join(root, 'javascript', 'vendor'), path.join(ext, 'javascript', 'vendor'), ['parsers.js', 'LICENSES.md']);
copy(path.join(root, 'java'), path.join(ext, 'java'), ['core.js', 'scan.js']);
copy(path.join(root, 'scanners'), path.join(ext, 'scanners'), ['index.js']);
