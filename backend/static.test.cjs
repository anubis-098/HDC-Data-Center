const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createApp } = require('./server.cjs');

test('every frontend module is served, revalidated and reachable', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hdc-static-test-'));
  const app = createApp({ directory, origin: 'http://test.local' });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const frontend = path.join(__dirname, '../frontend');
  const modules = ['', 'pages/'].flatMap(folder => fs.readdirSync(path.join(frontend, folder)).filter(name => name.endsWith('.js')).map(name => '/' + folder + name));
  try {
    for (const name of modules) {
      const response = await fetch(base + name);
      assert.equal(response.status, 200, name);
      assert.match(response.headers.get('content-type'), /^text\/javascript/);
      for (const [, imported] of (await response.text()).matchAll(/from '([^']+)'/g)) assert.ok(modules.includes(imported), `${name} imports ${imported}`);
    }
    for (const [, page] of fs.readFileSync(path.join(frontend, 'app.js'), 'utf8').matchAll(/\['([a-z]+)', '/g)) assert.ok(modules.includes(`/pages/${page}.js`), page);
    const first = await fetch(base + '/');
    assert.match(await first.text(), /CJ|HDC Data Center/);
    assert.equal(first.headers.get('content-encoding'), 'gzip');
    assert.equal((await fetch(base + '/', { headers: { 'If-None-Match': first.headers.get('etag') } })).status, 304);
    for (const blocked of ['/package.json', '/branding/SOURCE.md', '/pages/missing.js', '/pages/%2e%2e/app.js.bak', '/..%2fbackend/server.cjs'])
      assert.equal((await fetch(base + blocked)).status, 404, blocked);
  } finally {
    await new Promise(resolve => app.server.close(resolve));
    app.db.close();
    fs.rmSync(directory, { recursive: true });
  }
});
