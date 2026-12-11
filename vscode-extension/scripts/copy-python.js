// Bundles the analyzer from ../python so the extension works without the rest of the repository.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', '..', 'python'), dst = path.join(__dirname, '..', 'python');
fs.mkdirSync(dst, {recursive: true});
for (const f of ['core.py', 'structscope_cli.py']) fs.copyFileSync(path.join(src, f), path.join(dst, f));
console.log('python/ kopyalandı:', dst);
