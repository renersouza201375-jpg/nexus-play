// Toca de verdade, no player do app, os vídeos de todas as fontes (internet real, sem simulação).
// Uso: node tests/fontes-reais.mjs [id ...]   Sem ids: todos os filmes e os episódios das séries, mais HLS e DASH.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));
const only = process.argv.slice(2);
let list = [
  ...read('classics.json').films.map((f) => ({ id: f.id, hash: '#/classico/' + encodeURIComponent(f.id), click: '#play', mudo: f.fala === 'mudo' })),
  ...read('serials.json').serials.flatMap((s) => s.episodes.map((e, i) => ({ id: e.id, hash: '#/seriado/' + s.id, click: `.ep[data-ep="${i}"]` }))),
  { id: 'HLS', hash: '#/teste-player', click: '[data-stream="0"]' }, { id: 'DASH', hash: '#/teste-player', click: '[data-stream="1"]' },
];
if (only.length) list = list.filter((x) => only.includes(x.id));

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const bad = [];
async function play(x) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(60000);
  try {
    await page.goto(base + x.hash); await page.click(x.click);
    await page.waitForFunction(() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 2; });
    const i = await page.evaluate(() => { const v = document.querySelector('.player video'); return { w: v.videoWidth, h: v.videoHeight, s: Math.round(v.duration), som: v.webkitAudioDecodedByteCount, src: v.currentSrc.split('/').pop(), falhas: window.NexusPlayerLog.filter((l) => /Falha/.test(l)).length }; });
    if (!i.w || (!i.som && !x.mudo)) throw new Error(i.w ? 'tocou sem som' : 'tocou sem imagem');
    console.log('OK     ', x.id, `${i.w}x${i.h}, ${Math.round(i.s / 60)} min, ${i.som ? 'com som' : 'sem som'}${i.falhas ? `, ${i.falhas} troca(s) de fonte` : ''}`);
    return true;
  } catch (e) {
    x.why = e.message.split('\n')[0] + ' | ' + (await page.evaluate(() => window.NexusPlayerLog?.slice(-2).join(' / ')).catch(() => ''));
    return false;
  } finally { await ctx.close(); }
}
async function round(items) {
  const queue = [...items], failed = [];
  await Promise.all(Array.from({ length: 5 }, async () => { for (let x; (x = queue.shift());) if (!(await play(x))) failed.push(x); }));
  return failed;
}
bad.push(...await round(await round(list))); // o acervo às vezes demora: quem falhou ganha uma segunda chance
await browser.close(); server.close();
bad.forEach((x) => console.log('FALHOU ', x.id, x.why));
console.log(`\n${list.length - bad.length}/${list.length} vídeos tocaram de verdade.`);
process.exit(bad.length ? 1 : 0);
