#!/usr/bin/env node
/* 本地静态服务器（2026-10-17）
 * ---------------------------------------------------------------------------
 * 为什么要专门写一个：`python3 -m http.server` **不压缩**。
 * 本站 style.css 源文件 428KB（gzip 160KB）、压缩产物 80KB（gzip 17KB）——
 * 用不压缩的服务器量 Lighthouse，会得到一份和线上完全无关的成绩单。
 * 这里照线上（GitHub Pages / Fastly）的做法：文本资源 gzip、静态资源长缓存。
 *
 * 用法：node tools/serve.mjs [端口]     默认 8788
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || 8788);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt']);

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p.split('/').some(part => part.startsWith('.')) || p.includes('\\')) { res.writeHead(404).end(); return; }
    if (p.endsWith('/')) p += 'index.html';
    const file = join(ROOT, normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(ROOT)) { res.writeHead(403).end('forbidden'); return; }
    const buf = await readFile(file);
    const ext = extname(file).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      /* HTML 每次回源（内容会变）；带 ?v= 的资源可以放心长缓存 */
      'Cache-Control': /[?&]v=[a-f0-9]+(?:&|$)/.test(req.url) ? 'public, max-age=31536000, immutable' : 'no-cache',
      Vary: 'Accept-Encoding',
    };
    if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      const gz = gzipSync(buf, { level: 9 });
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = gz.length;
      res.writeHead(200, headers).end(gz);
    } else {
      headers['Content-Length'] = buf.length;
      res.writeHead(200, headers).end(buf);
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`rain.meow → http://127.0.0.1:${PORT}  (gzip on, 长缓存)`);
});
