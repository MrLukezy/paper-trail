// 内网静态服务：把 dist/index.html 挂到 0.0.0.0:PORT，供局域网访问
//   node tools/serve.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PORT = Number(process.argv[2] || process.env.PORT || 8123);
const ROOT = path.resolve('dist');
const ENTRY = path.join(ROOT, 'index.html');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  // 内网/办公网段放前面
  const rank = (ip) => (ip.startsWith('10.') ? 0 : ip.startsWith('192.168.') ? 1 : ip.startsWith('172.') ? 3 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** 只允许 dist 目录内的文件，避免路径穿越 */
function resolve(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
  const full = path.resolve(ROOT, rel);
  return full.startsWith(ROOT) ? full : null;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method Not Allowed');
    return;
  }
  let file = resolve(req.url || '/');
  if (!file) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // 单文件游戏：其它路径一律回落到 index.html
    file = ENTRY;
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(buf);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`serving ${ENTRY}`);
  console.log(`local   http://127.0.0.1:${PORT}/`);
  for (const ip of lanAddresses()) console.log(`LAN     http://${ip}:${PORT}/`);
});

process.on('SIGINT', () => server.close(() => process.exit(0)));