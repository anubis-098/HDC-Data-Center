const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.join(__dirname, '../frontend');
const allowed = /^(?:(?:pages\/)?[a-z-]+\.js|styles\.css|branding\/cj-logistics\.(?:png|svg)|fonts\/sarabun-(?:thai|latin|latin-ext|vietnamese)-(?:400|600|700)-normal\.woff2)$/;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const cache = new Map();

function load(name) {
  const file = path.join(root, name);
  const modified = fs.statSync(file).mtimeMs;
  const cached = cache.get(name);
  if (cached?.modified === modified) return cached;
  const body = fs.readFileSync(file);
  const entry = {
    modified, body,
    etag: '"' + crypto.createHash('sha256').update(body).digest('base64url').slice(0, 22) + '"',
    gzip: /\.(?:html|js|css|svg)$/.test(name) ? zlib.gzipSync(body) : null,
  };
  cache.set(name, entry);
  return entry;
}

function serveStatic(req, res, pathname) {
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (name !== 'index.html' && !allowed.test(name)) return false;
  let entry;
  try { entry = load(name); } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  res.setHeader('ETag', entry.etag);
  res.setHeader('Cache-Control', name.startsWith('fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304); res.end(); return true; }
  const gzip = entry.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body = gzip ? entry.gzip : entry.body;
  if (gzip) res.setHeader('Content-Encoding', 'gzip');
  res.writeHead(200, { 'Content-Type': types[path.extname(name)], 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
  return true;
}

module.exports = { serveStatic };
