import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(dir, 'baseline', 'raw', 'api');
fs.mkdirSync(outDir, { recursive: true });

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === 'GET' && (req.url === '/collect.js' || req.url === '/')) {
    const body = fs.readFileSync(path.join(dir, 'collect.js'));
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
    res.end(body);
    return;
  }
  if (req.method !== 'POST' || req.url !== '/dump') {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    const parsed = JSON.parse(body);
    const name = String(parsed.name || 'dump').replace(/[^A-Za-z0-9._-]/g, '_');
    fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(parsed.data ?? parsed, null, 2));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, name }));
  });
});

server.listen(5199, '127.0.0.1', () => {
  console.log('sweep collector listening on http://127.0.0.1:5199/dump');
});
