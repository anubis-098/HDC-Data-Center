const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
for (const folder of ['backend', 'frontend', 'frontend/pages', 'scripts'])
  for (const name of fs.readdirSync(path.join(root, folder)))
    if (/\.c?js$/.test(name)) execFileSync(process.execPath, ['--check', path.join(root, folder, name)], { stdio: 'inherit' });
