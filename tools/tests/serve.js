// Сервер для браузерных проверок без Python: отдает папку app на http://localhost:8765.
// Запуск: node tools/tests/serve.js [порт]
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..', '..', 'app'),
  PORT = +process.argv[2] || 8765;
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/plain',
};
http
  .createServer((req, res) => {
    let p;
    try {
      p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    } catch {
      return res.writeHead(400).end();
    }
    if (!p.startsWith(ROOT)) return res.writeHead(403).end();
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    fs.readFile(p, (e, b) => {
      if (e) return res.writeHead(404).end('not found');
      res.writeHead(200, {
        'Content-Type':
          (TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream') +
          (/^text|json|javascript|svg/.test(TYPES[path.extname(p).toLowerCase()] || '') ? '; charset=utf-8' : ''),
      });
      res.end(b);
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log('http://localhost:' + PORT + '/index.html'));
