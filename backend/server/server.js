const fs = require('node:fs');
const path = require('node:path');
const { handleApiRequest } = require('../routes/apiRoutes');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request payload too large.'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Malformed JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function resolveFrontendFile(frontendDir, urlPathname) {
  const baseDir = path.resolve(frontendDir);
  const cleanPath = decodeURIComponent(urlPathname.split('?')[0]);
  const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, rel);
  const rootWithSep = baseDir.endsWith(path.sep)
    ? baseDir
    : baseDir + path.sep;

  if (resolved !== baseDir && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    return resolved;
  }
  const fallback = path.join(baseDir, 'index.html');
  return fs.existsSync(fallback) ? fallback : null;
}

function createRequestHandler({
  frontendDir = path.resolve(__dirname, '../../frontend'),
  store,
} = {}) {
  return async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');

    if (await handleApiRequest(req, res, url, readJsonBody, store)) {
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const filePath = resolveFrontendFile(frontendDir, url.pathname);
    if (!filePath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(data);
  };
}

module.exports = {
  createRequestHandler,
  resolveFrontendFile,
};
