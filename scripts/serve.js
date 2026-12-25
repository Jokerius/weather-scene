// The demo needs a server: browsers do not load ES modules from file:// pages.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SERVED = ['demo', 'src'].map((dir) => path.join(ROOT, dir) + path.sep);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const port = Number(process.env.PORT ?? 8080); // 0: any free port

const server = http.createServer(async (req, res) => {
  if (!URL.canParse(req.url, 'http://localhost')) return res.writeHead(400).end('bad url'); // "//"
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/') return res.writeHead(302, { location: '/demo/' }).end();
  let file;
  try {
    file = path.resolve(ROOT, `.${decodeURIComponent(pathname)}${pathname.endsWith('/') ? 'index.html' : ''}`);
  } catch {
    return res.writeHead(400).end('bad url'); // a stray % in the URL
  }
  // a served folder without its slash; the location comes from the folder's name, never from the request
  if (SERVED.includes(file + path.sep)) return res.writeHead(302, { location: `/${path.basename(file)}/` }).end();
  // only what the demo loads: never .git or other files of the repository
  if (!SERVED.some((dir) => file.startsWith(dir))) return res.writeHead(403).end();
  let body;
  try {
    body = await fs.readFile(file);
  } catch {
    return res.writeHead(404).end('not found');
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
});
server.listen(port, '127.0.0.1', () => console.log(`demo on http://127.0.0.1:${server.address().port}/`));
