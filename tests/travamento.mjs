// Internet lenta de verdade: um servidor que entrega o vídeo devagar. Confere que o player junta um trecho, baixa a qualidade e lembra disso.
// Uso: node tests/travamento.mjs   (CHROME=caminho para escolher o navegador; ANTIGO=1 só mede quantas vezes o vídeo para)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const mp4 = fs.readFileSync(path.join(root, 'media/teste-player.mp4')); // 30 s, 46 KB por segundo de filme
const server = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), kbps = +u.searchParams.get('kb');
  if (kbps) {
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || 'bytes=0-'), s = +m[1], e = m[2] ? +m[2] : mp4.length - 1;
    r.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${e}/${mp4.length}`, 'content-length': e - s + 1 });
    for (let i = s; i <= e && !r.destroyed; i += kbps * 100) { r.write(mp4.subarray(i, Math.min(e + 1, i + kbps * 100))); await new Promise((f) => setTimeout(f, 100)); }
    return r.end();
  }
  let f = path.join(root, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const results = [], ok = (n, c, i = '') => results.push([!!c, n, String(i)]);
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const V = (kb, quality, extra) => ({ src: `media/filme-${quality}.mp4?kb=${kb}`, quality, ...extra });

async function scene(name, fn) {
  const c = await browser.newContext({ serviceWorkers: 'block' });
  await c.route((u) => !u.href.startsWith(base), (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }));
  const p = await c.newPage(); p.setDefaultTimeout(60000); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => { window.paradas = 0; document.addEventListener('waiting', (e) => { if (e.target.currentTime > 0.3) window.paradas++; }, true); });
  try { await p.goto(base); await p.waitForFunction(() => window.NexusPlayer); await fn(p); } catch (e) { ok(`${name}: fluxo sem travar`, false, e.message.split('\n')[0] + ' ' + await p.evaluate(() => window.NexusPlayerLog.join(' | ')).catch(() => '')); }
  ok(`${name}: sem erros de JavaScript`, !errors.length, errors.join(' | ')); await c.close();
}
const open = (p, s) => p.evaluate((x) => { window.NexusPlayer(x, { title: 'Filme de teste', itemHref: '#/x' }); }, s);
const srcOf = (p) => p.evaluate(() => document.querySelector('.player video')?.src || '');
const log = (p) => p.evaluate(() => window.NexusPlayerLog.join(' | '));
const holding = (p) => p.waitForFunction(() => /Carregando um trecho/.test(document.querySelector('.pl-msg:not([hidden])')?.textContent || ''));
const fimDoFilme = (p) => p.waitForFunction(() => /Fim do filme/.test(document.querySelector('.pl-msg')?.textContent || ''), null, { timeout: 120000 });

if (process.env.ANTIGO) {
  await scene('Medição', async (p) => { const t = Date.now(); await open(p, V(30, 480)); await fimDoFilme(p); console.log('Paradas no filme de 30 s:', await p.evaluate(() => window.paradas), 'tempo total:', Math.round((Date.now() - t) / 1000) + ' s'); });
} else await Promise.all([
  scene('Uma versão só', async (p) => {
    await open(p, V(30, 480)); await holding(p);
    ok('Travou: junta um trecho antes de continuar, com aviso', await p.evaluate(() => document.querySelector('.player video').paused));
    ok('Enquanto junta, o botão continua mostrando pausar', (await p.locator('.player [data-a=play]').textContent()) === '❚❚');
    await fimDoFilme(p); const n = await p.evaluate(() => window.paradas);
    ok('O filme vai até o fim com poucas paradas', n <= 3, n);
  }),
  scene('Duas versões', async (p) => {
    await open(p, V(15, 480, { alternatives: [V(2000, 240)] }));
    await holding(p); const t = await p.evaluate(() => document.querySelector('.player video').currentTime);
    await p.waitForFunction((x) => { const v = document.querySelector('.player video'); return v?.src.includes('filme-240') && !v.paused && v.currentTime > x + 0.5; }, t);
    ok('Travou de novo: passa para a versão mais leve no mesmo ponto', (await p.evaluate(() => document.querySelector('.player video').currentTime)) < t + 12, await log(p));
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.player'));
    await open(p, V(2000, 480, { alternatives: [V(2000, 240)] })); await p.waitForSelector('.player video');
    ok('O próximo filme já começa pela versão mais leve', (await srcOf(p)).includes('filme-240'));
    await p.click('.player [data-a=quality]'); await p.locator('.pl-menu [data-pick]', { hasText: '480p' }).click(); await p.waitForFunction(() => document.querySelector('.player video')?.src.includes('filme-480'));
    await p.click('.player [data-a=back]'); await open(p, V(2000, 480, { alternatives: [V(2000, 240)] })); await p.waitForSelector('.player video');
    ok('Escolher uma qualidade maior desliga o começo pela mais leve', (await srcOf(p)).includes('filme-480'));
  }),
  scene('Escolha da pessoa', async (p) => {
    await open(p, V(2000, 240, { alternatives: [V(15, 480)] })); await p.waitForFunction(() => document.querySelector('.player video')?.currentTime > 0.3);
    await p.click('.player [data-a=quality]'); await p.locator('.pl-menu [data-pick]', { hasText: '480p' }).click();
    await holding(p); await p.waitForTimeout(16000);
    ok('Qualidade escolhida na mão não é trocada sozinha', (await srcOf(p)).includes('filme-480'), await log(p));
    await holding(p); await p.click('.player [data-a=play]'); await p.waitForTimeout(3000);
    ok('Pausar enquanto junta o trecho deixa pausado', await p.evaluate(() => document.querySelector('.player video').paused && document.querySelector('.pl-msg').hidden));
  }),
  scene('Internet boa', async (p) => {
    await open(p, V(2000, 480, { alternatives: [V(2000, 240)] })); await p.waitForFunction(() => document.querySelector('.player video')?.currentTime > 3);
    await p.evaluate(() => { document.querySelector('.player video').currentTime = 20; }); await p.waitForFunction(() => document.querySelector('.player video')?.currentTime > 22);
    ok('Com internet boa, fica na melhor qualidade e pular não conta como travamento', (await srcOf(p)).includes('filme-480') && !/Travou/.test(await log(p)), await log(p));
  }),
]);
await browser.close(); server.close();
for (const [c, n, i] of results) console.log((c ? 'PASSOU' : 'FALHOU').padEnd(7), n, i && !c ? '— ' + i : '');
const fail = results.filter((r) => !r[0]).length;
console.log(`\n${results.length - fail}/${results.length} verificações passaram.`);
process.exit(fail ? 1 : 0);
