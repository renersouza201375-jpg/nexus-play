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
// Áudio: todas as rádios, a primeira faixa de cada livro ou álbum e o episódio mais novo de cada podcast
const au = read('audio.json'), got = read('audio-itens.json');
list.push(...au.radios.map((r) => ({ id: 'radio:' + r.id, hash: '#/musica/radios', click: `[data-radio="${r.id}"]`, som: true, embed: !!r.embed })),
  { id: 'tv:tvbrasil', hash: '#/canal/tvbrasil', click: '.chhead [data-embed]', embed: true },
  ...au.itens.filter((i) => got.itens[i.id]?.ok).map((i) => ({ id: i.id, hash: '#/audio/' + encodeURIComponent(i.id), click: '.track', som: true })),
  ...au.podcasts.filter((p) => got.podcasts[p.id] && !got.podcasts[p.id].fora).map((p) => ({ id: 'podcast:' + p.id, hash: '#/audio/' + p.id, click: '.track', som: true })));
// PARTE: audio, video ou um terço dos vídeos (video-1, video-2, video-3)
const [part, third] = (process.env.PARTE || '').split('-');
if (part) list = list.filter((x) => (/^(radio|tv|podcast):/.test(x.id) || got.itens[x.id] ? 'audio' : 'video') === part).filter((x, i) => !third || i % 3 === third - 1);
if (only.length) list = list.filter((x) => only.includes(x.id));

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const bad = [];
// Velocidade do servidor (até 6 MB ou 15 s do meio do arquivo) comparada com o que o filme gasta para não travar
async function rate(url) {
  const h = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15000) }), size = +h.headers.get('content-length'), from = Math.floor(size / 2);
  const t = Date.now(), r = await fetch(url, { headers: { range: `bytes=${from}-${Math.min(size - 1, from + 6e6)}`, origin: 'http://localhost' }, signal: AbortSignal.timeout(20000) }); let n = 0;
  for await (const c of r.body) { n += c.length; if (Date.now() - t > 15000) break; }
  return { size, mbps: n * 8 / 1e6 / ((Date.now() - t) / 1000), host: new URL(r.url).host, cors: r.headers.get('access-control-allow-origin') };
}
async function speed({ url, s }) {
  if (!/archive\.org/.test(url)) return '';
  try {
    const a = await rate(url), need = a.size * 8 / 1e6 / s, slow = a.mbps < need * 2;
    let out = `, ${a.host} ${a.mbps.toFixed(1)} Mbps, filme pede ${need.toFixed(1)}${slow ? ' LENTO' : ''}`;
    if (slow) { // a cópia do acervo em outro servidor é mais rápida?
      const [, id, file] = /\/(?:download|items)\/([^/]+)\/(.+)$/.exec(url), m = await (await fetch('https://archive.org/metadata/' + id, { signal: AbortSignal.timeout(15000) })).json();
      for (const x of m.alternate_locations?.workable || []) { const b = await rate(`https://${x.server}${x.dir}/${file}`).catch((e) => ({ mbps: 0, host: x.server, cors: e.message })); out += ` | cópia ${b.host} ${b.mbps.toFixed(1)} Mbps cors=${b.cors}`; }
      const again = await rate(url); out += ` | de novo ${again.host} ${again.mbps.toFixed(1)} cors=${again.cors}`;
    }
    return out;
  } catch (e) { return ', velocidade não medida: ' + e.message; }
}
async function play(x) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(60000);
  try {
    await page.goto(base + x.hash); await page.click(x.click);
    if (x.embed) { // player da emissora: confere se a página oficial abre aqui dentro com algo para tocar
      await page.waitForFunction(() => window.NexusPlayerLog.some((l) => /Player oficial aberto/.test(l)));
      const f = page.frames().find((y) => y.url().startsWith('https://aovivo.ebc.com.br/')); if (!f) throw new Error('o player oficial não abriu');
      await f.waitForSelector('video, audio, button, iframe', { state: 'attached', timeout: 30000 });
      console.log('ABRIU  ', x.id, 'player oficial da emissora'); return true;
    }
    if (x.som) {
      await page.waitForFunction(() => { const v = document.querySelector('.player audio'); return v && !v.paused && v.currentTime > 2; });
      const s = await page.evaluate(() => { const v = document.querySelector('.player audio'); return { som: v.webkitAudioDecodedByteCount, d: v.duration, falhas: window.NexusPlayerLog.filter((l) => /Falha/.test(l)).length }; });
      if (!s.som) throw new Error('tocou sem som');
      console.log('OK     ', x.id, isFinite(s.d) ? Math.round(s.d / 60) + ' min' : 'ao vivo', 'com som' + (s.falhas ? `, ${s.falhas} troca(s) de fonte` : '')); return true;
    }
    await page.waitForFunction(() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 2; });
    const i = await page.evaluate(() => { const v = document.querySelector('.player video'); return { w: v.videoWidth, h: v.videoHeight, s: Math.round(v.duration), som: v.webkitAudioDecodedByteCount, src: v.currentSrc.split('/').pop(), url: v.currentSrc, falhas: window.NexusPlayerLog.filter((l) => /Falha/.test(l)).length }; });
    if (!i.w || (!i.som && !x.mudo)) throw new Error(i.w ? 'tocou sem som' : 'tocou sem imagem');
    console.log('OK     ', x.id, `${i.w}x${i.h}, ${Math.round(i.s / 60)} min, ${i.som ? 'com som' : 'sem som'}${i.falhas ? `, ${i.falhas} troca(s) de fonte` : ''}${await speed(i)}`);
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
// Por que falhou: o que o servidor respondeu para o endereço exato
await Promise.all(bad.map(async (x) => {
  const url = au.radios.find((r) => 'radio:' + r.id === x.id)?.src || got.podcasts[x.id.replace('podcast:', '')]?.list[0].src; if (!url) return;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { range: 'bytes=0-', referer: 'http://localhost/' } }); await r.body?.cancel(); x.why += `\n         ${r.status} ${r.headers.get('content-type')} corp=${r.headers.get('cross-origin-resource-policy')} acao=${r.headers.get('access-control-allow-origin')} csp=${r.headers.get('content-security-policy')?.slice(0, 60)} nosniff=${r.headers.get('x-content-type-options')} ${url} => ${r.url}`; } catch (e) { x.why += `\n         ${e.cause?.code || e.message} ${url}`; }
}));
bad.forEach((x) => console.log('FALHOU ', x.id, x.why));
console.log(`\n${list.length - bad.length}/${list.length} fontes funcionaram de verdade.`);
process.exit(bad.length ? 1 : 0);
