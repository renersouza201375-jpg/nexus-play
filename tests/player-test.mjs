// Roda a página TESTE DO PLAYER num navegador de verdade (Chromium) e imprime o resultado de cada item.
// Uso: node tests/player-test.mjs [url-base]   (padrão: servidor local na porta 8099)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let server, base = process.argv[2];
if (!base) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  server = http.createServer((req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
      if (req.url === '/' || req.url.startsWith('/?')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(path.join(root, 'index.html'))); }
      res.writeHead(404); return res.end();
    }
    const size = fs.statSync(p).size, type = types[path.extname(p)] || 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) { const s = +m[1] || 0, e = m[2] ? +m[2] : size - 1; res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${s}-${e}/${size}`, 'accept-ranges': 'bytes', 'content-length': e - s + 1 }); return fs.createReadStream(p, { start: s, end: e }).pipe(res); }
    res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' }); fs.createReadStream(p).pipe(res);
  }).listen(8099);
  base = 'http://localhost:8099/';
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '#/teste-player');
await page.waitForSelector('#d-run');
console.log(await page.locator('.dtab').innerText());
await page.click('#d-run');
await page.waitForSelector('#d-res li.total', { timeout: 120000 });
await page.click('#d-full'); await page.waitForTimeout(1500);
for (const li of await page.locator('#d-res li').allInnerTexts()) console.log(li.replace(/\n/g, ' — '));
console.log('Erros de JavaScript:', errors.length ? errors : 'nenhum');
await browser.close(); server?.close();
