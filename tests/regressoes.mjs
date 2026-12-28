// Testes dos problemas corrigidos na auditoria de 12/2026, com vídeo de verdade (media/teste-player.mp4).
// Uso: node tests/regressoes.mjs   (dados simulados; CHROME=caminho para escolher o navegador)
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handler } from './fixtures.mjs';

const src = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-'));
for (const d of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'data', 'icons', 'media', 'scripts', 'tests']) fs.cpSync(path.join(src, d), path.join(root, d), { recursive: true });
for (const d of ['tmdb', 'sports']) fs.rmSync(path.join(root, 'data', d), { recursive: true, force: true }); // gerados na publicação

const results = [];
const ok = (name, cond, info = '') => results.push([!!cond, name, String(info)]);

/* ---- Robô do catálogo ---- */
const KEY = 'chavesecreta0123456789abcdef0123';
const run = (key) => execFileSync('node', ['--import', './tests/mock-fetch.mjs', 'scripts/build-catalog.mjs'], { cwd: root, env: { ...process.env, TMDB_KEY: key }, encoding: 'utf8' });
ok('Catálogo: sem a chave cadastrada, a publicação continua e avisa', /não cadastrado/.test(run('')) && !fs.existsSync(path.join(root, 'data/tmdb')));
const log = run(KEY);
const idx = JSON.parse(fs.readFileSync(path.join(root, 'data/tmdb/index.json'), 'utf8'));
ok('Catálogo: robô gera filmes e séries', Object.keys(idx.movies).length > 50 && Object.keys(idx.tvByImdb).length > 5, log.trim().split('\n').pop());
const leak = fs.readdirSync(path.join(root, 'data'), { recursive: true }).filter((f) => fs.statSync(path.join(root, 'data', f)).isFile() && fs.readFileSync(path.join(root, 'data', f), 'utf8').includes(KEY));
ok('Segurança: a chave do TMDB não aparece em nada que é publicado', !leak.length && !log.includes(KEY) && /tmdbKey: ''/.test(fs.readFileSync(path.join(root, 'js/config.js'), 'utf8')), leak.join());

/* ---- Robô das fontes ---- */
const srcFile = path.join(root, 'data/sources.json'), info = JSON.parse(fs.readFileSync(srcFile, 'utf8'));
execFileSync('node', ['--import', './tests/mock-fetch.mjs', 'scripts/check-sources.mjs'], { cwd: root, env: { ...process.env, ESPERA_MS: 0 }, encoding: 'utf8' });
ok('Fontes: acervo sem resposta não apaga o que já se sabia', JSON.stringify(JSON.parse(fs.readFileSync(srcFile, 'utf8')).items) === JSON.stringify(info.items));
/* ---- Robô do áudio ---- */
execFileSync('node', ['--import', './tests/mock-fetch.mjs', 'scripts/build-audio.mjs'], { cwd: root, env: { ...process.env, ESPERA_MS: 0 }, encoding: 'utf8' });
const aud = JSON.parse(fs.readFileSync(path.join(root, 'data/audio-itens.json'), 'utf8')), pod = aud.podcasts['samba-da-minha-terra'];
ok('Áudio: robô lê o RSS (ordem, duração, endereço) e ignora vídeo', pod.list.map((e) => e.title).join() === 'Novo,Antigo' && pod.list[0].src === 'https://exemplo.org/b.mp3?x=1&y=2' && pod.list[1].src.startsWith('https:') && pod.list[1].s === 3723 && pod.img.startsWith('https:'), JSON.stringify(pod));
ok('Áudio: acervo sem resposta não apaga as faixas conhecidas', Object.values(aud.itens).filter((i) => i.list?.length).length === 24);
aud.itens.casavelha_1504_librivox = { ok: false, why: 'O acervo retirou este áudio do ar.' }; fs.writeFileSync(path.join(root, 'data/audio-itens.json'), JSON.stringify(aud));
/* ---- Cópia dos esportes ---- */
execFileSync('node', ['--import', './tests/mock-fetch.mjs', 'scripts/build-sports.mjs'], { cwd: root, encoding: 'utf8' });
const snap = JSON.parse(fs.readFileSync(path.join(root, 'data/sports/index.json'), 'utf8'));
ok('Esportes: robô guarda agenda, classificação e notícias', snap.events['bra.1'].length === 4 && snap.tables['bra.1'].groups[0].rows.length === 2 && snap.news['bra.1'].length === 1);
fs.rmSync(path.join(root, 'data/sports'), { recursive: true });
// Um filme e um capítulo retirados do ar, para conferir que não oferecem PLAY
info.items.oliver_twist = { ok: false, why: 'O acervo retirou este vídeo do ar.' };
info.items.captain_america_ep2 = { ok: false, why: 'O acervo retirou este vídeo do ar.' };
fs.writeFileSync(srcFile, JSON.stringify(info));
// Um filme só com a legenda do acervo, mesmo depois que o robô criar a nossa
const legFile = path.join(root, 'data/legendas.json'), leg = JSON.parse(fs.readFileSync(legFile, 'utf8')); delete leg.items.his_girl_friday; fs.writeFileSync(legFile, JSON.stringify(leg));
fs.writeFileSync(path.join(root, 'media/quebrado.mp4'), 'isto não é um vídeo');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp4': 'video/mp4' };
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
  if (/negado/.test(f)) { r.writeHead(403); return r.end(); }
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const mp4 = fs.readFileSync(path.join(root, 'media/teste-player.mp4'));
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

// No máximo 8 cenários ao mesmo tempo: com todos juntos, o navegador fica sem memória
let running = 0; const waiting = [];
async function scene(name, opts, fn) {
  if (running >= 8) await new Promise((r) => waiting.push(r));
  running++;
  try { await runScene(name, opts, fn); } finally { running--; waiting.shift()?.(); }
}
async function runScene(name, { settings, slow, failVideo, sw, block, device } = {}, fn) {
  if (process.env.SO && !name.includes(process.env.SO)) return; // SO=Esportes roda só esses cenários
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: sw ? 'allow' : 'block', ...device });
  const st = { failVideo, tmdb: 0, espn: 0, video: [], other: 0 };
  await ctx.route((u) => !u.href.startsWith(base), async (route) => {
    const url = route.request().url();
    if (/archive\.org\/metadata/.test(url) && st.meta) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(st.meta) });
    if (/archive\.org\/cors\/.*\.srt/.test(url)) return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '1\r\n00:00:00,00 --> 00:00:29,50\r\nLegenda do acervo\r\n' });
    if (/archive\.org\/(download|\d+\/items)/.test(url)) {
      st.video.push(url);
      if (st.fail === 'rede') return route.abort('internetdisconnected');
      if (st.failVideo || st.fail?.test(url)) return route.fulfill({ status: 404, body: '' });
      const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || 'bytes=0-'), s = +m[1], e = m[2] ? +m[2] : mp4.length - 1;
      return route.fulfill({ status: 206, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${e}/${mp4.length}`, 'access-control-allow-origin': '*' }, body: mp4.subarray(s, e + 1) });
    }
    if (/radioaovivo|stream3\.camara|exemplo\.org/.test(url)) return st.radioFora ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'video/mp4', body: mp4 });
    if (/aovivo\.ebc/.test(url)) return route.fulfill({ status: 200, contentType: 'text/html', body: '<button>tocar</button>' });
    if (/exemplo-pirata/.test(url)) st.other++;
    if (block && url.includes(block)) return route.abort();
    if (url.includes('api.themoviedb.org')) st.tmdb++;
    if (url.includes('espn.com')) st.espn++;
    if (slow && url.includes(slow)) await new Promise((r) => setTimeout(r, 1500));
    const h = handler(url);
    return h ? route.fulfill({ status: 200, contentType: h.type || 'application/json', body: h.body || JSON.stringify(h.json) }).catch(() => {}) : route.fulfill({ status: 404, body: '' }).catch(() => {});
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  try {
    if (settings) await page.addInitScript((s) => { if (!localStorage.getItem('np:settings')) localStorage.setItem('np:settings', JSON.stringify(s)); }, settings);
    await fn(page, st, ctx);
  } catch (e) { ok(`${name}: fluxo sem travar`, false, e.message.split('\n')[0]); }
  ok(`${name}: sem erros de JavaScript`, !errors.length, errors.join(' | '));
  await ctx.close();
}
const resumeOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('np:resume') || '[]'));
const vt = (page) => page.evaluate(() => document.querySelector('.player video')?.currentTime ?? -1);
const playing = (page) => page.waitForFunction(() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 0.5; });
const srcOf = (page) => page.locator('.player video').getAttribute('src');
const cue = (page, text) => page.waitForFunction((t) => [...document.querySelector('.player video').textTracks].some((x) => x.mode === 'showing' && x.activeCues?.[0]?.text.includes(t)), text);
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);

await Promise.all([
  scene('Catálogo', {}, async (page, st) => {
    await page.goto(base + '#/filmes'); await page.waitForSelector('#s-populares .card');
    ok('Catálogo: página Filmes mostra as prateleiras sem chave no aparelho', (await page.locator('.shelf').count()) >= 10, await page.locator('.shelf').count());
    await page.click('.chip[data-cat=comedia]'); await page.waitForSelector('.grid .card');
    await page.selectOption('#f-avail', 'sub'); await page.waitForTimeout(300);
    const nSub = await page.locator('.grid .card').count();
    ok('Catálogo: filtro de disponibilidade funciona', nSub > 0 && (await page.locator('.grid .badge').allTextContents()).every((t) => t === 'Assinatura'), nSub);
    await page.locator('.grid .card').first().click(); await page.waitForSelector('.dinfo h1');
    ok('Catálogo: ficha abre com elenco e trailer', (await page.locator('.person').count()) > 0 && (await page.locator('#trailer').count()) === 1);
    await go(page, '#/filmes'); await page.waitForSelector('#f-q'); await page.fill('#f-q', 'filme'); await page.waitForSelector('.gtitle');
    ok('Catálogo: busca de filme funciona', (await page.locator('.grid .card').count()) > 0);
    ok('Catálogo: nenhuma chamada direta ao TMDB sai do aparelho', st.tmdb === 0, st.tmdb);
    await go(page, '#/perfil'); await page.waitForSelector('#p-cert');
    await page.evaluate(() => localStorage.setItem('np:settings', JSON.stringify({ maxCertification: '10' })));
    await go(page, '#/filmes/comedia'); await page.waitForSelector('.gtitle, .empty');
    ok('Curadoria: perfil até 10 anos não vê filmes de 12', (await page.locator('.grid .card').count()) === 0);
    const id = Object.keys(idx.movies)[0];
    await go(page, '#/filme/' + id); await page.waitForSelector('.dinfo h1');
    ok('Curadoria: título bloqueado não oferece nem o trailer', (await page.locator('#trailer').count()) === 0 && (await page.locator('.dinfo').textContent()).includes('fora da curadoria'));
  }),
  scene('Player', {}, async (page, st) => {
    await page.goto(base + '#/seriado/zorro-1937'); await page.waitForSelector('.ep.playable');
    await page.locator('.ep.playable').nth(1).click(); await page.waitForFunction(() => document.querySelector('.player video')?.currentTime > 0.5);
    ok('Player: botão Áudio só aparece quando há outra faixa', !(await page.locator('.player [data-a=audio]').isVisible()));
    await page.evaluate(() => { document.querySelector('.player video').currentTime = 6; });
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem('np:resume') || '[]')[0]?.t || 0) > 5, null, { timeout: 15000 });
    ok('Progresso: é salvo enquanto o vídeo toca, sem precisar fechar', (await page.locator('.player').count()) === 1);
    await page.click('.player [data-a=back]');
    const saved = (await resumeOf(page))[0].t;
    st.failVideo = true;
    await page.reload(); await go(page, '#/'); await page.waitForSelector('[data-resume]'); await page.click('[data-resume]');
    await page.waitForSelector('.player [data-a=retry]');
    ok('Player: erro mostra motivo e link oficial', (await page.locator('.pl-msg').textContent()).includes('código 4') && (await page.locator('.pl-msg a').count()) === 1);
    await page.click('.player [data-a=retry]'); await page.waitForTimeout(500); await page.click('.player [data-a=back]');
    ok('Progresso: falha do vídeo não apaga o ponto salvo', Math.abs(((await resumeOf(page))[0]?.t || 0) - saved) < 1, saved);
    st.failVideo = false;
    await page.reload(); await page.waitForSelector('[data-resume]'); await page.click('[data-resume]'); await page.waitForFunction(() => document.querySelector('.player video')?.currentTime > 5);
    ok('Continuar assistindo: volta no ponto certo', (await vt(page)) >= saved - 1, await vt(page));
    await page.evaluate(() => { const v = document.querySelector('.player video'); v.currentTime = v.duration - 0.5; });
    await page.waitForSelector('.player [data-a=next]');
    await page.click('.player [data-a=next]'); await page.waitForTimeout(400);
    ok('Continuar assistindo: seriado retomado oferece o próximo capítulo', /cap\. 3/.test(await page.locator('.player h3').textContent()));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok('Player: Voltar fecha', (await page.locator('.player').count()) === 0);
  }),
  scene('Fontes: troca automática', {}, async (page, st) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { downlink: 0.5 } })); // estimativa errada do navegador não pode baixar a qualidade
    await page.goto(base + '#/classico/The_General_Buster_Keaton'); await page.click('#play'); await playing(page);
    ok('Fontes: começa pelo servidor rápido do acervo', /\.ca\.archive\.org\/.*The_General\.mp4$/.test(await srcOf(page)), await srcOf(page));
    await page.click('.player [data-a=back]');
    st.fail = /\.ca\.archive\.org/; await page.click('#play'); await playing(page);
    ok('Fontes: servidor rápido fora do ar, segue pelo endereço comum na mesma qualidade', /\/\/archive\.org\/download\/.*The_General\.mp4$/.test(await srcOf(page)), await srcOf(page));
    await page.click('.player [data-a=back]'); await page.evaluate(() => localStorage.removeItem('np:fontes'));
    st.fail = /The_General\.mp4/; await page.click('#play');
    await playing(page);
    ok('Fontes: quando a primeira falha, toca a outra autorizada', /_512kb\.mp4/.test(await srcOf(page)), await srcOf(page));
    await page.click('.player [data-a=source]');
    ok('Fontes: menu mostra fornecedor, autorização e situação', /Internet Archive[\s\S]*funcionando agora[\s\S]*domínio público/i.test(await page.locator('.pl-menu').innerText()), await page.locator('.pl-menu').innerText());
    await page.keyboard.press('Escape');
    ok('Fontes: Voltar fecha só o menu', (await page.locator('.pl-menu').count()) === 0 && (await page.locator('.player').count()) === 1);
    st.fail = null;
    await page.evaluate(() => { document.querySelector('.player video').currentTime = 9; }); await page.waitForTimeout(500);
    await page.click('.player [data-a=quality]');
    ok('Qualidade: filme oferece as duas versões do acervo', /480p[\s\S]*✓ 240p/.test(await page.locator('.pl-menu').innerText()), await page.locator('.pl-menu').innerText());
    await page.locator('.pl-menu [data-pick]', { hasText: '480p' }).click();
    await page.waitForFunction(() => /The_General\.mp4/.test(document.querySelector('.player video')?.src) && document.querySelector('.player video').currentTime > 8.5);
    ok('Qualidade: trocar mantém o ponto do vídeo', (await vt(page)) < 14, await vt(page));
    await page.click('.player [data-a=back]');
    ok('Progresso: ponto salvo com a mesma identidade de antes, mesmo trocando de fonte', /^src:.*The_General_512kb\.mp4$/.test((await resumeOf(page))[0]?.id), (await resumeOf(page))[0]?.id);
    st.fail = /^https:\/\/(?!dn1\.ca)/; st.meta = { files: [{ name: 'The_General.mp4' }], alternate_locations: { workable: [{ server: 'dn1.ca.archive.org', dir: '/0/items/The_General_Buster_Keaton' }] } };
    await page.click('#play'); await playing(page);
    ok('Fontes: com o servidor principal fora, usa a cópia oficial em outro servidor', /dn1\.ca\.archive\.org/.test(await srcOf(page)), await srcOf(page));
    await page.click('.player [data-a=back]');
    st.fail = /./; st.meta = { files: [{ name: 'outro.mp4' }] };
    await page.click('#play'); await page.waitForSelector('.player [data-a=retry]');
    ok('Diagnóstico: arquivo que sumiu do acervo vira "Link inválido"', /Link inválido/.test(await page.locator('.pl-msg').textContent()), await page.locator('.pl-msg').textContent());
  }),
  scene('Fontes: autorização', {}, async (page, st) => {
    await page.goto(base); await page.waitForSelector('.mainnav');
    await page.evaluate(() => { window.NexusPlayer({ src: 'https://exemplo-pirata.test/filme.m3u8' }, { title: 'x' }); });
    await page.waitForSelector('.pl-msg:not([hidden])');
    ok('Fontes: endereço não autorizado é recusado sem nem ser acessado', /não autorizada/.test(await page.locator('.pl-msg').textContent()) && (await page.locator('.player video').count()) === 0 && st.other === 0);
    await page.click('.player [data-a=back]');
    for (const [src, want] of [['media/nao-existe.m3u8', 'Link inválido'], ['media/negado.m3u8', 'Acesso negado'], ['media/nao-existe.mpd', 'Link inválido'], ['media/negado.mp4', 'Acesso negado'], ['media/quebrado.mp4', 'Formato incompatível']]) {
      await page.evaluate((x) => { window.NexusPlayer({ src: x }, { title: 'x' }); }, src);
      await page.waitForSelector('.player [data-a=retry]');
      const t = await page.locator('.pl-msg').textContent();
      ok(`Diagnóstico: ${src} vira "${want}"`, t.includes(want), t);
      await page.click('.player [data-a=back]');
    }
  }),
  scene('Fontes: fora do ar', {}, async (page) => {
    await page.goto(base + '#/classico/oliver_twist'); await page.waitForSelector('.dinfo h1');
    ok('PLAY: filme fora do ar na fonte não mostra o botão', (await page.locator('#play').count()) === 0 && /retirou este vídeo/.test(await page.locator('.dinfo').textContent()));
    await go(page, '#/seriado/captain-america-1944'); await page.waitForSelector('.eps, .empty');
    if (!(await page.locator('.eps').count())) { const id = await page.evaluate(async () => (await (await fetch('data/serials.json')).json()).serials.find((s) => s.episodes.some((e) => e.id === 'captain_america_ep2')).id); await go(page, '#/seriado/' + id); await page.waitForSelector('.eps'); }
    ok('PLAY: capítulo fora do ar fica desligado', await page.locator('.ep').nth(1).isDisabled());
    await page.locator('.ep').nth(0).click(); await playing(page);
    await page.evaluate(() => { const v = document.querySelector('.player video'); v.currentTime = v.duration - 0.5; }); await page.waitForSelector('.player [data-a=next]');
    ok('PLAY: próximo capítulo pula o que está fora do ar', /capítulo 3/.test(await page.locator('.player [data-a=next]').textContent()));
  }),
  scene('Fontes: internet caiu', {}, async (page, st, ctx) => {
    await page.goto(base + '#/classico/superman_1941'); await page.waitForSelector('#play');
    await ctx.setOffline(true); st.fail = 'rede'; await page.click('#play');
    await page.waitForSelector('.player [data-a=retry]');
    ok('Diagnóstico: sem internet é avisado', /Sem conexão/.test(await page.locator('.pl-msg').textContent()));
    st.fail = null; await ctx.setOffline(false); await playing(page);
    ok('Fontes: o vídeo volta sozinho quando a internet volta', (await vt(page)) > 0);
  }),
  scene('Fontes: sem imagem', {}, async (page) => {
    await page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: undefined }); const d = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'videoWidth'); Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { get() { return this.src.includes('_512kb') ? d.get.call(this) : 0; } }); });
    await page.goto(base + '#/classico/suddenly'); await page.click('#play');
    await page.waitForFunction(() => { const v = document.querySelector('.player video'); return v?.src.includes('_512kb') && v.currentTime > 0.5; });
    ok('Fontes: não tenta em outro servidor o arquivo que o aparelho não toca', (await page.evaluate(() => window.NexusPlayerLog.filter((l) => /Abrindo/.test(l)).length)) === 2, await page.evaluate(() => window.NexusPlayerLog.join()));
    ok('Fontes: vídeo com som e sem imagem troca de versão', /incompatível/i.test(await page.evaluate(() => window.NexusPlayerLog.join())), await page.evaluate(() => window.NexusPlayerLog.join() + ' | ' + navigator.connection?.downlink));
  }),
  scene('Fontes: transmissão travada', {}, async (page) => {
    await page.goto(base + '#/classico/superman_1941'); await page.click('#play'); await playing(page);
    await page.evaluate(() => { const v = document.querySelector('.player video'); window.preso = v; v.pause = () => {}; Object.defineProperty(v, 'currentTime', { get: () => 3, set() {} }); });
    await page.waitForFunction(() => { const v = document.querySelector('.player video'); return v && v !== window.preso && v.currentTime > 3; }, null, { timeout: 40000 });
    ok('Fontes: transmissão parada por 20 s é reaberta no mesmo ponto', /interrompida/.test(await page.evaluate(() => window.NexusPlayerLog.join())));
  }),
  scene('Legendas', {}, async (page) => {
    await page.goto(base + '#/classico/his_girl_friday'); await page.click('#play'); await playing(page);
    await page.click('.player [data-a=cc]'); await page.locator('.pl-menu [data-pick]', { hasText: 'Inglês' }).click(); await cue(page, 'Legenda do acervo');
    ok('Legendas: a do acervo (.srt) aparece no filme', true);
    await page.click('.player [data-a=cc]'); await page.locator('.pl-menu [data-pick]', { hasText: 'Desativadas' }).click();
    ok('Legendas: desativar funciona', await page.evaluate(() => [...document.querySelector('.player video').textTracks].every((t) => t.mode === 'disabled')));
  }),
  scene('Idioma e legenda', {}, async (page) => {
    const on = () => page.evaluate(() => [...document.querySelector('.player video').textTracks].filter((t) => t.mode === 'showing').map((t) => t.language + ':' + (t.cues?.length || 0)).join());
    const showing = (l) => page.waitForFunction((x) => [...(document.querySelector('.player video')?.textTracks || [])].some((t) => t.mode === 'showing' && t.language === x && t.cues?.length > 5), l);
    await page.goto(base + '#/classico/Sintel'); await page.waitForSelector('.langs');
    ok('Idioma: a ficha mostra o áudio e as legendas', /inglês \(original\).*português, inglês/.test(await page.locator('.langs').textContent()), await page.locator('.langs').textContent());
    await page.click('#play'); await playing(page); await showing('pt');
    ok('Legendas: filme em inglês começa com a legenda em português', /^pt:\d+$/.test(await on()), await on());
    await page.click('.player [data-a=audio]');
    ok('Idioma: o menu diz o idioma do som e oferece a legenda', /Inglês \(som original\)[^]*Legenda em português/.test(await page.locator('.pl-menu').textContent()));
    await page.locator('.pl-menu [data-pick]', { hasText: 'som original' }).click(); ok('Idioma: escolher o som original não quebra nada', /^pt:/.test(await on()));
    await page.click('.player [data-a=cc]'); await page.locator('.pl-menu [data-pick]', { hasText: 'Inglês' }).click(); await showing('en');
    ok('Legendas: trocar de idioma deixa só uma ligada', /^en:\d+$/.test(await on()), await on());
    await page.click('.player [data-a=cc]'); await page.locator('.pl-menu [data-pick]', { hasText: 'Desativadas' }).click(); await page.click('.player [data-a=back]');
    await go(page, '#/classico/Tears-of-Steel'); await page.click('#play'); await playing(page); await page.waitForTimeout(800);
    ok('Legendas: desligada, continua desligada no próximo filme', (await on()) === '', await on());
    await page.click('.player [data-a=audio]'); await page.locator('.pl-menu [data-pick]', { hasText: 'Legenda em português' }).click(); await showing('pt'); await page.click('.player [data-a=back]');
    await go(page, '#/classico/CosmosLaundromatFirstCycle'); await page.click('#play'); await playing(page); await showing('pt');
    ok('Legendas: a escolha vale para o próximo filme', true);
    const bad = await page.evaluate(async () => { const { items } = await (await fetch('data/legendas.json')).json(), out = [], s = (x) => x.split(':').reduce((a, b) => a * 60 + +b, 0);
      const { items: src } = await (await fetch('data/sources.json')).json();
      for (const [id, l] of Object.entries(items)) for (const x of l) { const t = await (await fetch('data/legendas/' + encodeURIComponent(x.file))).text(); let last = 0; const m = [...t.matchAll(/^(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})$/gm)];
        if (!t.startsWith('WEBVTT') || m.length < 5 || /\uFFFD/.test(t)) out.push(x.file); for (const [, a, b] of m) { if (s(b) <= s(a) || s(a) < last) out.push(x.file + ' ' + a); last = s(a); } if (last > (src[id]?.versions?.[0]?.s || Infinity)) out.push(x.file + ' passa do fim do filme'); } return out; });
    ok('Legendas: os arquivos do projeto estão certos', !bad.length, bad.join(' | '));
  }),
  ...['HLS', 'DASH'].map((n, i) => scene(n, {}, async (page) => {
    await page.goto(base + '#/teste-player'); await page.click(`[data-stream="${i}"]`); await playing(page);
    await page.focus('.player [data-a=quality]'); await page.keyboard.press('Enter'); await page.waitForSelector('.pl-menu');
    for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowUp');
    ok(`${n}: setas do controle ficam dentro do menu`, await page.evaluate(() => !!document.activeElement.closest('.pl-menu')));
    await page.locator('.pl-menu [data-pick]', { hasText: '180p' }).click();
    await page.waitForFunction(() => document.querySelector('.player video').videoHeight === 180);
    ok(`${n}: toca e troca de qualidade sem recomeçar`, (await vt(page)) > 1);
    await page.click('.player [data-a=cc]'); await page.locator('.pl-menu [data-pick]', { hasText: 'Português' }).click(); await cue(page, 'egenda');
    ok(`${n}: legenda da transmissão aparece`, true);
  })),
  scene('Trailer reserva', {}, async (page) => {
    await page.route('**/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.YT={Player:function(el,o){setTimeout(()=>{o.events.onReady();o.videoId==='ruim'?o.events.onError({data:150}):o.events.onStateChange({data:1})},50);window.vid=o.videoId;return{playVideo(){},pauseVideo(){},getPlayerState(){return 1},getCurrentTime(){return 1},getDuration(){return 9},seekTo(){},getVideoLoadedFraction(){return 1},destroy(){}}}};onYouTubeIframeAPIReady()" }));
    await page.goto(base); await page.waitForSelector('.mainnav');
    await page.evaluate(() => { window.NexusPlayer({ youtube: 'ruim', alternatives: [{ youtube: 'bom' }] }, { title: 't' }); });
    await page.waitForFunction(() => window.vid === 'bom'); await page.waitForTimeout(400);
    ok('Trailer: se o dono bloqueia o primeiro, tenta outro trailer oficial', (await page.locator('.player').count()) === 1 && (await page.locator('.pl-msg').isHidden()));
  }),
  scene('Trailer', { slow: 'youtube.com' }, async (page) => {
    await page.goto(base + '#/filme/' + Object.keys(idx.movies)[0]); await page.click('#trailer'); await page.waitForTimeout(300);
    await page.click('.player [data-a=back]');
    ok('Player: Voltar funciona enquanto o YouTube ainda carrega', (await page.locator('.player').count()) === 0);
  }),
  scene('Navegação', { settings: { tmdbKey: 'x'.repeat(32) }, slow: '/movie/' }, async (page) => {
    await page.goto(base + '#/filme/1203'); await page.waitForTimeout(300);
    await go(page, '#/minha-lista'); await page.waitForTimeout(2500);
    ok('Navegação: ficha lenta não toma o lugar da página atual', (await page.locator('h1').first().textContent()) === 'Minha biblioteca', await page.locator('h1').first().textContent());
  }),
  scene('Esportes', { slow: 'espn.com' }, async (page, st) => {
    await page.clock.install(); await page.goto(base + '#/esportes/hoje'); await page.clock.runFor(300);
    await go(page, '#/minha-lista'); await page.waitForTimeout(2500); await page.clock.runFor(500);
    const before = st.espn; await page.clock.runFor(130000); await page.waitForTimeout(500);
    ok('Esportes: sair da página desliga a atualização automática', st.espn === before, `${before} -> ${st.espn}`);
  }),
  scene('Esportes fora do ar', { block: 'espn.com' }, async (page) => {
    await page.goto(base + '#/esportes/hoje'); await page.waitForSelector('.empty');
    ok('Esportes: falha da fonte é avisada, sem dizer que não há jogos', /não respondeu/.test(await page.locator('.empty').textContent()), await page.locator('.empty').textContent());
  }),
  scene('Híbrida', { settings: { tmdbKey: 'a'.repeat(32), maxCertification: '14' } }, async (page, st) => {
    const main = (s) => page.locator(`.dinfo [data-watch=${s}]`);
    await page.goto(base + '#/filme/45745'); await page.waitForSelector('.dinfo [data-watch]');
    ok('Ficha: filme que toca aqui mostra ASSISTIR AGORA', /Assistir agora/.test(await main('here').textContent()));
    await main('here').click(); await playing(page);
    ok('Ficha: ASSISTIR AGORA toca o filme do acervo', /Sintel/.test(st.video[0]), st.video[0]);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('np:historico') || '[]').length === 1);
    await page.click('.player [data-a=source]');
    ok('Fontes: menu mostra a licença livre do filme', /Creative Commons/.test(await page.locator('.pl-menu').innerText()));
    await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('.player')?.dispatchEvent(new CustomEvent('np:close')));
    await go(page, '#/filme/9001'); await page.waitForSelector('.dinfo [data-watch=free]');
    ok('Ficha: opção gratuita oficial mostra ASSISTIR GRATUITAMENTE', /Assistir gratuitamente: Mercado Play/.test(await main('free').textContent()) && /mercadolivre/.test(await main('free').getAttribute('href')));
    ok('Onde assistir: um item por serviço, com preço e país', (await page.locator('.wrow').count()) === 2 && /Grátis com anúncios/.test(await page.locator('#onde').textContent()) && /Estados Unidos/.test(await page.locator('.wmore').textContent()) && /JustWatch/.test(await page.locator('#onde').textContent()));
    ok('Onde assistir: serviço com busca abre já com o título', /netflix\.com\/search\?q=Gr%C3%A1tis%20Oficial/.test(await page.locator('.wrow a').nth(1).getAttribute('href')));
    await go(page, '#/filme/9002'); await page.waitForSelector('.dinfo [data-watch=open]');
    ok('Ficha: só em serviço externo mostra ABRIR, sem PLAY falso', /^Abrir HBO Max \(canal no Prime Video\)/.test(await main('open').textContent()) && !/Assistir/.test(await page.locator('.dinfo .acts').textContent()));
    await go(page, '#/filme/299536'); await page.waitForSelector('.dinfo [data-watch=open]');
    ok('Ficha: botão do serviço abre a página do próprio título', (await main('open').getAttribute('href')) === 'https://www.disneyplus.com/browse/entity-9a136e06-852a-41bf-b71d-fa061cb43225' && /Abre a página deste título em Disney\+/.test(await page.locator('.dinfo').textContent()), await main('open').getAttribute('href'));
    ok('Onde assistir: sem a página do título, abre a busca do serviço', /clarotvmais\.com\.br\/busca\?q=Vingadores/.test(await page.locator('.wrow a').nth(2).getAttribute('href')) && /paramountplus\.com\/br\/search/.test(await page.locator('.wrow a').nth(1).getAttribute('href')));
    await go(page, '#/filme/9003'); await page.waitForSelector('.dinfo [data-watch=open]');
    ok('Ficha: código fora do formato é ignorado e abre o endereço oficial', (await main('open').getAttribute('href')) === 'https://www.disneyplus.com/pt-br' && /Procure o título lá/.test(await page.locator('.dinfo').textContent()));
    await go(page, '#/filme/1000'); await page.waitForSelector('.dinfo .acts');
    ok('Ficha: sem serviço confirmado não oferece ABRIR nem ASSISTIR', !/Abrir|Assistir/.test(await page.locator('.dinfo .acts').textContent()));
    await page.click('[data-save=fav]'); await go(page, '#/minha-lista/favoritos'); await page.waitForSelector('.grid .card');
    ok('Favoritos: título favoritado aparece na aba', (await page.locator('.grid .card').count()) === 1);
    await go(page, '#/minha-lista/historico'); await page.waitForSelector('.hrow');
    ok('Histórico: guarda o filme que tocou', /Sintel/.test(await page.locator('.hrow').textContent()));
    await page.click('.hplay'); await playing(page);
    ok('Histórico: abre o filme de novo', true);
    await page.evaluate(() => document.querySelector('.player').dispatchEvent(new CustomEvent('np:close')));
    await page.click('[data-hx]'); ok('Histórico: dá para apagar', (await page.locator('.hrow').count()) === 0);
    await go(page, '#/busca/sintel'); await page.waitForSelector('.qchips'); await page.waitForSelector('text=direto nos serviços');
    ok('Pesquisa: mostra primeiro o que toca aqui e atalhos para os serviços', /Para assistir aqui/.test(await page.locator('.gtitle').first().textContent()) && (await page.locator('.sect .acts a[href*="sintel"]').count()) >= 5);
    await page.click('.qchips [data-k=rent]');
    ok('Pesquisa: filtro por tipo de acesso funciona', (await page.locator('.grid .card').count()) === 0);
    await go(page, '#/gratis/novos'); await page.waitForSelector('#pd .card');
    ok('Grátis: filtro depois de 2000 mostra só os filmes de licença livre', (await page.locator('#pd .card').count()) === 15, await page.locator('#pd .card').count());
    await go(page, '#/fontes'); await page.waitForSelector('[data-src=archive]');
    const t = await page.locator('[data-src=archive]').textContent();
    ok('Fontes: painel mostra formato, região, autorização, situação e última verificação', /MP4/.test(t) && /Região/.test(t) && /Autorização/.test(t) && /vídeos no ar/.test(t) && /Última verificação: \d/.test(t), t);
    await page.click('#sp-check'); await page.waitForFunction(() => [...document.querySelectorAll('[data-src=nexus] .st')].some((x) => /Respondeu agora/.test(x.textContent)));
    ok('Fontes: verificar agora consulta de verdade', true);
  }),
  scene('Filmes longos', {}, async (page, st) => {
    const mins = (sel) => page.$$eval(sel + ' .dur', (l) => l.map((x) => { const m = /(?:(\d+)h )?(\d+)\s?min/.exec(x.textContent); return (+m[1] || 0) * 60 + +m[2]; }));
    const films = JSON.parse(fs.readFileSync(path.join(root, 'data/classics.json'), 'utf8')).films, names = films.map((f) => f.original.toLowerCase() + f.year);
    ok('Grátis: nenhum filme repetido na lista', new Set(names).size === names.length, names.filter((n, i) => names.indexOf(n) !== i).join());
    await page.goto(base); await page.waitForSelector('#h-free .card');
    const home = await mins('#h-free'), cards = await page.locator('#h-free .card').count();
    ok('Início: a primeira fileira é a de filmes grátis, só com longas e a duração à vista', cards > 100 && home.length === cards && Math.min(...home) >= 60 && await page.evaluate(() => document.querySelector('#main .shelf, #main .hero').closest('#h-free') !== null), `${cards} ${Math.min(...home)}`);
    await page.locator('#h-free .card .poster').first().click(); await playing(page);
    ok('Início: um toque no cartaz já começa o filme', st.video.length > 0 && page.url().replace(/#\/?$/, '') === base);
    await page.evaluate(() => document.querySelector('.player').dispatchEvent(new CustomEvent('np:close')));
    await page.locator('#h-free .card .meta').first().click(); await page.waitForSelector('#play');
    ok('Início: o nome embaixo do cartaz abre a ficha', /#\/classico\//.test(page.url()));
    await go(page, '#/gratis'); await page.waitForSelector('#pd .card');
    const all = await mins('#pd'), first = all.findIndex((m) => m < 60);
    ok('Grátis: os longas vêm antes e os curtas ficam separados no fim', first > 100 && all.slice(first).every((m) => m < 60) && (await page.locator('#pd .gtitle').count()) === 2, first);
    await page.click('.chip[data-g=longos]'); ok('Grátis: filtro Mais de 1h30', Math.min(...await mins('#pd')) >= 90);
    await go(page, '#/classico/Sintel'); await page.waitForSelector('.dinfo');
    ok('Ficha: curta avisa que é curta', /Curta/.test(await page.locator('.dinfo .facts').textContent()), await page.locator('.dinfo .facts').textContent());
  }),
  scene('Parceiros', {}, async (page, st) => {
    const f = { nome: 'Distribuidora Teste', autorizacao: 'Contrato 1', regioes: ['BR'] }, mk = (id, src, x = {}, fonte = f) => ({ id, title: 'Título ' + id, original: id, year: 2024, minutes: 1, genre: 'Drama', fala: 'pt', overview: '', src, fonte, ...x });
    await page.route('**/data/parceiros.json', (r) => r.fulfill({ json: { titulos: [
      mk('bom', 'https://archive.org/download/a/b.mp4'), mk('vencido', 'https://x.org/v.mp4', {}, { ...f, ate: '2020-01-01' }), mk('fora', 'https://x.org/f.mp4', {}, { ...f, regioes: ['US'] }), mk('semcontrato', 'https://x.org/s.mp4', {}, { nome: 'x' }), mk('pago', 'https://archive.org/download/a/p.mp4', { plano: 'premium' })], afiliados: { netflix: { param: 'ref', value: 'np' } } } }));
    await page.goto(base + '#/gratis'); await page.waitForSelector('#pd .card');
    const all = await page.locator('#pd').textContent();
    ok('Parceiros: só entra título com autorização, dentro do prazo e da região', /Título bom/.test(all) && !/vencido|fora|semcontrato/.test(all));
    await go(page, '#/classico/parceiro-pago'); await page.waitForSelector('#play'); await page.click('#play'); await page.waitForSelector('.pl-msg:not([hidden])');
    ok('Planos: conteúdo de plano inativo não toca e não cobra', /ainda não está disponível/.test(await page.locator('.pl-msg').textContent()) && !st.video.length);
    ok('Planos: link de parceria só com código cadastrado', await page.evaluate(async () => { const { partnerUrl, adFor } = await import('./js/planos.js'); return partnerUrl('netflix', 'https://www.netflix.com/search?q=a') === 'https://www.netflix.com/search?q=a&ref=np' && partnerUrl('disney', 'https://d.com/') === 'https://d.com/' && adFor({}) === null; }));
  }),
  scene('Esportes: cópia', { block: 'espn.com' }, async (page) => {
    const at = (h) => new Date(Date.now() + h * 3600e3).toISOString(), e = (id, h, state) => ({ id: 'bra.1:' + id, date: at(h), name: 'x', state, home: { id: '1', name: 'Casa', full: 'Casa', score: '2' }, away: { id: '2', name: 'Fora', full: 'Fora', score: '1' }, broadcasts: [], completed: false });
    await page.route('**/data/sports/index.json', (r) => r.fulfill({ json: { updated: at(-2), events: { 'bra.1': [e('9', -0.01, 'in')] }, tables: { 'bra.1': { season: '2026', groups: [{ name: 'g', cols: [['points', 'PTS', 'Pontos']], rows: [{ id: '1', name: 'Casa', rank: 1, note: '', v: { points: '9' } }] }] } }, news: {} } }));
    await page.goto(base + '#/esportes/hoje'); await page.waitForSelector('.game');
    ok('Esportes: sem a fonte, mostra a cópia com aviso e sem inventar placar', /Dados salvos em/.test(await page.locator('#sp-body').textContent()) && (await page.locator('.game .score').count()) === 0 && /Sem placar agora/.test(await page.locator('.game').textContent()));
    await go(page, '#/esportes/tabelas'); await page.waitForSelector('.tbl td');
    ok('Esportes: classificação também usa a cópia', /Dados salvos em/.test(await page.locator('#sp-body').textContent()));
  }),
  scene('Central esportiva', {}, async (page) => {
    await page.goto(base + '#/esportes/tabelas'); await page.waitForSelector('.tbl tbody tr');
    ok('Classificação: em ordem e com a legenda em português', /^1\s*Time A1\s*89/.test((await page.locator('.tbl tbody tr').first().innerText()).trim()) && /Os 8 melhores avançam/.test(await page.locator('.tnotes').textContent()), await page.locator('.tbl tbody tr').first().innerText());
    await page.locator('.tbl tbody a').nth(1).click(); await page.waitForSelector('#t-f'); await page.waitForSelector('#t-sq li');
    ok('Clube: mostra campanha, próximo jogo, resultado, notícias e elenco', /20-5-3/.test(await page.locator('.thead').textContent()) && (await page.locator('.game').count()) === 2 && (await page.locator('.news').count()) === 1 && /Craque/.test(await page.locator('#t-sq').textContent()));
    await page.click('#t-f'); await page.waitForFunction(() => JSON.parse(localStorage.getItem('np:avisos') || '[]').length === 1);
    ok('Meus times: seguir um time liga o aviso do próximo jogo', true);
    await go(page, '#/esportes/times'); await page.waitForSelector('#tm-next .game');
    ok('Meus times: lista o próximo jogo do time seguido', (await page.locator('#tm-mine .tchip').count()) === 1);
    await page.locator('#tm-next .game').first().focus(); await page.keyboard.press('Enter'); await page.waitForSelector('#jogo');
    ok('Jogo: OK no card abre a página, com onde assistir separado', /não transmite este jogo/.test(await page.locator('.where-box').textContent()) && /CazéTV/.test(await page.locator('.where-box').textContent()) && !(await page.locator('#jogo').textContent()).includes('▶'));
    ok('Jogo: antes de começar não mostra placar nem estatística', !/2 - 1/.test(await page.locator('#jogo').textContent()) && (await page.locator('.stat').count()) === 0);
    ok('Avisos: jogo de time seguido já vem com aviso ligado', /Aviso ligado/.test(await page.locator('#g-al').textContent()));
    ok('Avisos: lembrete do Google Agenda com data certa', /dates=\d{8}T\d{6}Z%2F\d{8}T\d{6}Z/.test(await page.locator('#g-gc').getAttribute('href')), await page.locator('#g-gc').getAttribute('href'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#g-ics')]);
    ok('Avisos: arquivo de calendário válido', /BEGIN:VEVENT[\s\S]*TRIGGER:-PT15M[\s\S]*END:VCALENDAR/.test(fs.readFileSync(await dl.path(), 'utf8')));
    await page.click('#g-al'); await page.evaluate(async () => { const { alerts } = await import('./js/avisos.js'); await alerts.refreshTeams(true); });
    ok('Avisos: desligado à mão não volta sozinho', await page.evaluate(async () => { const { alerts } = await import('./js/avisos.js'); return alerts.all().length === 1 && !alerts.has(alerts.all()[0].id); }));
    await go(page, '#/jogo/bra.1%3Abra.14'); await page.waitForSelector('.stat');
    ok('Jogo: encerrado mostra placar, lances e estatísticas', /2 - 1/.test(await page.locator('.gscore').textContent()) && (await page.locator('.lances li').count()) === 1 && (await page.locator('.stat').count()) === 2);
    await go(page, '#/esportes/noticias'); await page.waitForSelector('.news');
    ok('Notícias: abre na fonte e não lista matéria só para assinantes', !(await page.locator('.ngrid').textContent()).includes('Só assinantes') && (await page.locator('.news').first().getAttribute('target')) === '_blank');
  }),
  scene('Música', {}, async (page, st) => {
    const hears = () => page.waitForFunction(() => { const a = document.querySelector('.player audio'); return a && !a.paused && a.currentTime > 0.5; });
    await page.goto(base + '#/musica'); await page.waitForSelector('[data-radio]');
    ok('Música: lista as 9 rádios oficiais', (await page.locator('[data-radio]').count()) === 9);
    await page.click('[data-radio=radio-senado]'); await hears();
    ok('Música: rádio toca no app, sem barra de tempo e sem acusar falta de imagem', !(await page.locator('.pl-bar').isVisible()) && !(await page.evaluate(() => window.NexusPlayerLog.some((l) => /Falha/.test(l)))));
    await page.click('[data-a=min]'); await go(page, '#/musica/livros'); await page.waitForSelector('.grid .card'); await page.waitForTimeout(300);
    ok('Música: minimizada, a rádio continua enquanto a pessoa navega', await page.evaluate(() => { const a = document.querySelector('.player.mini audio'); return a && !a.paused; }) && (await page.locator('.grid .card').count()) === 18);
    await go(page, '#/audio/casavelha_1504_librivox'); await page.waitForSelector('.dinfo h1');
    ok('Música: item fora do ar não mostra botão de ouvir', (await page.locator('[data-t]').count()) === 0 && (await page.locator('.dinfo').textContent()).includes('retirou'));
    await go(page, '#/audio/dom_casmurro_2102_librivox'); await page.locator('.track').nth(1).click(); await hears();
    ok('Música: um som de cada vez', (await page.locator('.player').count()) === 1);
    await page.evaluate(() => { const a = document.querySelector('.player audio'); a.currentTime = a.duration - 0.4; });
    await page.waitForFunction(() => /Capítulos XI/.test(document.querySelector('.pl-art b')?.textContent));
    ok('Música: no fim, a próxima faixa começa sozinha', true); await hears();
    await page.evaluate(() => { document.querySelector('.player audio').currentTime = 12; }); await page.waitForTimeout(300); await page.click('[data-a=back]');
    await go(page, '#/minha-lista/continuar'); await page.locator('.hplay').first().click(); await hears();
    ok('Música: "Continuar" volta na faixa e no ponto certos', (await page.evaluate(() => document.querySelector('.player audio').currentTime)) > 11 && (await page.locator('.pl-art b').textContent()).includes('XI'));
    await page.click('[data-a=back]'); await go(page, '#/audio/samba-da-minha-terra'); await page.locator('.track').first().click(); await hears();
    ok('Música: podcast toca no app', (await page.locator('.pl-art small').textContent()).includes('Rádio Câmara')); await page.click('[data-a=back]');
    await go(page, '#/audio/capitulo-rock'); await page.waitForSelector('.dinfo h1');
    ok('Música: podcast que só toca no próprio site abre lá, sem PLAY aqui', (await page.locator('.dinfo .btn.gold').getAttribute('href')) === 'https://exemplo.gov.br/rock' && !(await page.locator('.page').textContent()).includes('▶'));
    await go(page, '#/busca/policarpo'); await page.waitForSelector('.card[data-id^=audio-]');
    ok('Música: audiolivro aparece na pesquisa', (await page.locator('.gtitle').allTextContents()).some((t) => t.includes('ouvir')));
    await go(page, '#/musica/servicos'); await page.fill('#mu-q', 'tom jobim');
    ok('Música: serviços pagos abrem a busca oficial, sem PLAY', (await page.locator('#mu-l a').first().getAttribute('href')) === 'https://open.spotify.com/search/tom%20jobim' && !(await page.locator('#mu').textContent()).includes('▶'));
    st.radioFora = true; await go(page, '#/musica'); await page.click('[data-radio=radio-camara]'); await page.waitForSelector('.pl-msg [data-a=retry]');
    ok('Música: rádio fora do ar explica o motivo', /fora do ar|indispon|código 503/i.test(await page.locator('.pl-msg').textContent()), await page.locator('.pl-msg').textContent());
  }),
  scene('TV pública', {}, async (page) => {
    await page.goto(base + '#/canal/tvbrasil'); await page.click('.chhead [data-embed]'); await page.waitForSelector('.player iframe');
    ok('TV: TV Brasil abre o player oficial da EBC, com a fonte citada', (await page.locator('.player iframe').getAttribute('src')).startsWith('https://aovivo.ebc.com.br/') && (await page.locator('.pl-credit').textContent()).includes('EBC'));
    await page.click('[data-a=back]');
    const no = await page.evaluate(async () => (await import('./js/fontes.js')).playable({ embed: 'https://site-qualquer.com/embed-tvbrasil.html' }));
    ok('TV: player de site não cadastrado é recusado', no === false);
    await go(page, '#/canal/cultura'); await page.waitForSelector('#yt-now p');
    ok('TV: canal sem confirmação de ao vivo não mostra PLAY enquanto verifica', !(await page.locator('.chhead .acts').textContent()).includes('▶'));
  }),
  scene('Locadora', {}, async (page) => {
    const rents = Object.values(idx.movies).filter((m) => m.rent.length), only = rents.find((m) => m.offers.join() === 'rent' && m.rent.length === 1), both = rents.find((m) => m.offers.includes('sub')), buy = Object.values(idx.movies).find((m) => m.offers.join() === 'rent' && !m.rent.length);
    await page.goto(base + '#/locadora'); await page.waitForSelector('#l-body .shelf .card'); await page.waitForTimeout(600);
    const ids = await page.locator('#l-body .card').evaluateAll((l) => l.map((c) => +c.dataset.id.replace('movie-', '')));
    ok('Locadora: só entra filme com aluguel, nunca o que só se compra', ids.length > 5 && ids.every((i) => idx.movies[i].rent.length) && !ids.includes(buy.id));
    ok('Locadora: selo continua Alugar e o card diz a loja', (await page.locator('#l-body .badge').allTextContents()).every((t) => t === 'Alugar') && /Apple TV/.test(await page.locator('#l-body .card').first().textContent()));
    await page.click('[data-store=prime]'); await page.waitForTimeout(400);
    const prime = await page.locator('#l-body .card').evaluateAll((l) => l.map((c) => +c.dataset.id.replace('movie-', '')));
    ok('Locadora: filtro por loja funciona', prime.length > 0 && prime.every((i) => idx.movies[i].rent.includes('prime')));
    await page.click('[data-store=claro]'); await page.waitForSelector('#l-body .empty');
    await page.click('[data-store=""]'); await page.waitForSelector('#l-body .shelf .more'); await page.click('#l-body .more[href="#/locadora/novidades"]'); await page.waitForSelector('#l-body .grid .card');
    ok('Locadora: Ver tudo abre a lista completa, já na ordem certa', (await page.locator('#l-sort').inputValue()) === 'novidades' && (await page.locator('#l-body .grid .card').count()) === Math.min(40, rents.length));
    await page.selectOption('#l-genre', '35'); await page.waitForSelector('#l-body .empty');
    ok('Locadora: filtro por gênero sem resultado avisa', /Nenhum filme para alugar/.test(await page.locator('#l-body').textContent()));
    await go(page, '#/filme/' + only.id); await page.waitForSelector('.dinfo [data-watch=rent]');
    ok('Ficha: filme só de aluguel abre a loja, sem Assistir', (await page.locator('.dinfo [data-watch=rent]').getAttribute('href')).startsWith('https://tv.apple.com/') && (await page.locator('.dinfo [data-watch=open]').count()) === 0 && /O pagamento e o filme ficam na loja/.test(await page.locator('.dinfo').textContent()));
    await go(page, '#/filme/' + both.id); await page.waitForSelector('.dinfo [data-watch=open]');
    ok('Ficha: filme de assinatura também oferece o aluguel', /Abrir Disney\+/.test(await page.locator('.dinfo [data-watch=open]').textContent()) && /Alugar em/.test(await page.locator('.dinfo [data-watch=rent]').textContent()));
    await go(page, '#/filme/' + buy.id); await page.waitForSelector('.dinfo [data-watch=open]');
    ok('Ficha: filme só de compra não promete aluguel', (await page.locator('.dinfo [data-watch=rent]').count()) === 0);
    await page.evaluate(() => { const p = [{ id: 'k', name: 'Lia', cert: '12', kids: true }]; localStorage.setItem('np:profiles', JSON.stringify(p)); localStorage.setItem('np:profile', '"k"'); localStorage.setItem('np:settings', JSON.stringify({ maxCertification: '12' })); });
    await page.goto(base + '#/filme/' + only.id); await page.reload(); await page.waitForSelector('.dinfo [data-watch=rent]');
    const n = page.context().pages().length; await page.click('.dinfo [data-watch=rent]'); await page.waitForTimeout(400);
    ok('Locadora: no perfil infantil, a loja não abre sem o responsável', page.context().pages().length === n && /responsável/.test(await page.locator('#toast').textContent()));
  }),
  scene('Pessoas', {}, async (page, st) => {
    await page.goto(base + '#/busca/avila'); await page.waitForSelector('.qcast .person');
    ok('Pessoas: busca acha ator sem acento e pelo sobrenome', /José Ávila/.test(await page.locator('.qcast').textContent()) && (await page.locator('.qcast .person').count()) === 1);
    await page.click('.qcast .person'); await page.waitForSelector('.who-head h1');
    ok('Pessoas: página mostra os títulos da pessoa', /José Ávila/.test(await page.locator('.who-head').textContent()) && (await page.locator('.grid .card').count()) > 5);
    await page.locator('.grid .card').first().click(); await page.waitForSelector('.dinfo a[href="#/pessoa/72"]'); await page.locator('.cast').scrollIntoViewIfNeeded(); await page.waitForSelector('a.person[href="#/pessoa/73"]');
    ok('Pessoas: ficha do filme liga elenco e direção', true);
    const tv = await page.context().newPage(); await tv.goto(base + '?tv=1' + new URL(page.url()).hash); await tv.waitForSelector('.dinfo h1'); await tv.waitForTimeout(300);
    ok('TV: ficha abre com o controle no botão principal, não no nome do diretor', await tv.evaluate(() => !!document.activeElement.closest('.dinfo .acts'))); await tv.close();
    await page.click('.dinfo a[href="#/pessoa/72"]'); await page.waitForFunction(() => /Diretora/.test(document.querySelector('.who-head h1')?.textContent));
    ok('Pessoas: diretora aparece com os filmes que dirigiu, e a equipe de som fica de fora', (await page.locator('.gtitle').first().textContent()) === 'Direção' && !JSON.parse(fs.readFileSync(path.join(root, 'data/tmdb/people.json'), 'utf8'))[74]);
    await page.evaluate(() => localStorage.setItem('np:settings', JSON.stringify({ maxCertification: '10' }))); await go(page, '#/pessoa/71'); await page.waitForSelector('.empty');
    ok('Pessoas: perfil infantil não vê títulos acima da idade', (await page.locator('.card').count()) === 0);
    await go(page, '#/pessoa/999999'); await page.waitForFunction(() => /não está no catálogo/.test(document.querySelector('#main').textContent));
    await go(page, '#/busca/serie do dia 2'); await page.waitForSelector('text=Na TV hoje');
    ok('Busca: programa de TV de hoje aparece com horário', /\d\d:\d\d/.test(await page.locator('.chgrid').first().textContent()));
    await go(page, '#/busca'); await page.waitForSelector('.sform');
    ok('Busca: guarda as últimas buscas', (await page.locator('.acts a').allTextContents()).join() === 'serie do dia 2,avila'); await page.click('#q-clear');
    ok('Busca: apaga as últimas buscas', (await page.evaluate(() => localStorage.getItem('np:buscas'))) === '[]');
    ok('Pessoas: nenhuma chamada direta ao TMDB sai do aparelho', st.tmdb === 0, st.tmdb);
  }),
  scene('Controle remoto', {}, async (page) => {
    // Para baixo percorre a página até o rodapé, sem pular para o menu lateral
    for (const h of ['minha-lista/historico', 'minha-lista/continuar', 'esportes/tabelas', 'filmes/comedia', 'em-alta']) {
      await page.goto(base + '?tv=1#/' + h); await page.waitForFunction(() => document.activeElement.closest('#main')); await page.waitForTimeout(600);
      let where = ''; for (let i = 0; i < 60 && !where; i++) { await page.keyboard.press('ArrowDown'); where = await page.evaluate(() => (document.activeElement.closest('.foot') ? 'rodapé' : document.activeElement.closest('.top') ? 'menu' : '')); }
      let menu = false; for (let i = 0; i < 12 && !menu; i++) { await page.keyboard.press('ArrowLeft'); menu = await page.evaluate(() => !!document.activeElement.closest('.top')); }
      ok(`Controle remoto: ${h} vai até o fim e volta ao menu`, where === 'rodapé' && menu, where);
    }
  }),
  scene('Biblioteca', {}, async (page, st) => {
    // Aparelho que já tinha dois perfis dividindo a mesma lista, antes desta versão
    const old = { id: 'movie-' + Object.keys(idx.movies)[0], title: 'Salvo antes', kind: 'movie', href: '#/filme/' + Object.keys(idx.movies)[0] };
    await page.addInitScript((o) => { if (localStorage.getItem('np:profiles')) return; localStorage.setItem('np:profiles', JSON.stringify([{ id: 'p1', name: 'Família', cert: '14' }, { id: 'p2', name: 'Ana', cert: '14' }])); localStorage.setItem('np:mylist', JSON.stringify([o])); }, old);
    const tab = (t, sel) => go(page, '#/minha-lista/' + t).then(() => page.waitForSelector(sel)), text = (s) => page.locator(s).allTextContents();
    await page.goto(base + '#/minha-lista'); await page.waitForSelector('.grid .card');
    ok('Biblioteca: o que já estava salvo continua lá', /Salvo antes/.test(await page.locator('.grid').textContent()));
    await tab('para-voce', 'text=Escolher meus gostos'); await page.waitForSelector('.shelf .card');
    ok('Para você: sem gostos, mostra populares e convida a escolher', (await text('.shelf h2')).includes('Populares agora') && !(await text('.shelf h2')).includes('Sugestões para você'));
    await tab('gostos', '#g-pick'); await page.click('.tchip:has-text("Aventura")');
    ok('Gostos: gênero fica marcado e guardado', (await page.getAttribute('.tchip:has-text("Aventura")', 'aria-pressed')) === 'true' && (await page.evaluate(() => localStorage.getItem('np:generos'))) === '[12]');
    // Filme com onde assistir: entra nas sugestões e sai delas depois de marcado como assistido
    await tab('para-voce', 'section:has-text("Sugestões para você") .card');
    const box = page.locator('.shelf:has(h2:text-is("Sugestões para você"))'), first = await box.locator('.card').first().getAttribute('data-id'), all = await box.locator('.card').evaluateAll((l) => l.map((c) => c.dataset.id));
    ok('Para você: só sugere títulos do gênero e com onde assistir', /Aventura/.test(await box.locator('.note').textContent()) && all.every((id) => idx.movies[id.slice(6)]?.genre_ids.includes(12) && idx.movies[id.slice(6)].offers.length), all.length);
    await go(page, '#/filme/' + first.slice(6)); await page.waitForSelector('.dinfo h1'); await page.click('.dinfo [data-save=seen]'); await page.click('.dinfo [data-save=fav]');
    ok('Assistidos: botão muda na hora', (await page.textContent('.dinfo [data-save=seen]')) === '✓ Já assisti');
    await tab('assistidos', '.grid .card'); await tab('para-voce', '.shelf:has(h2:text-is("Sugestões para você")) .card');
    ok('Para você: não repete o que já foi visto', !(await box.locator('.card').evaluateAll((l) => l.map((c) => c.dataset.id))).includes(first));
    await go(page, '#/serie/tvm-42'); await page.waitForSelector('.dinfo h1'); await page.click('.dinfo [data-save=fav]');
    await page.evaluate(() => localStorage.setItem('np:times', JSON.stringify([{ id: '12', name: 'Time A2', league: 'bra.1' }])));
    await tab('para-voce', '.shelf:has-text("Novos episódios") .card'); await page.waitForSelector('.shelf .game');
    ok('Para você: novos episódios e próximos jogos dos times', /T2E1 saiu em/.test(await page.locator('.shelf:has-text("Novos episódios")').textContent()) && /Próximos jogos/.test((await text('.shelf h2')).join()));
    await go(page, '#/'); await page.waitForSelector('#h-rows .shelf h2:text-is("Para você")'); ok('Início: mostra a fila Para você', true);
    // Filme do acervo visto até o fim
    const cid = JSON.parse(fs.readFileSync(path.join(root, 'data/classics.json'), 'utf8')).films.find((f) => f.id !== 'oliver_twist').id;
    await go(page, '#/classico/' + cid); await page.waitForSelector('.dinfo .btn.gold'); await page.click('.dinfo .btn.gold'); await playing(page);
    await page.evaluate(() => { const v = document.querySelector('.player video'); v.currentTime = v.duration - 0.3; });
    await page.waitForFunction(() => /classic-/.test(localStorage.getItem('np:assistidos') || '')); ok('Assistidos: filme visto até o fim entra sozinho', true);
    await page.click('.player [data-a=back]');
    // Outro perfil
    await go(page, '#/perfil'); await page.click('.prof[data-p=p2]'); await tab('', '.grid .card');
    ok('Perfis: quem já existia leva uma cópia da lista antiga', (await page.locator('.grid .card').count()) === 1);
    await tab('assistidos', '.empty'); await tab('gostos', '#g-pick');
    ok('Perfis: assistidos e gostos não se misturam', (await page.locator('.tchip.on').count()) === 0);
    await go(page, '#/perfil'); await page.waitForSelector('#p-del'); await page.click('#p-del');
    ok('Perfis: excluir pede confirmação', (await page.locator('.prof[data-p=p2]').count()) === 1 && /Toque de novo/.test(await page.textContent('#p-del')));
    await page.click('#p-del'); await page.waitForFunction(() => !document.querySelector('.prof[data-p=p2]'));
    ok('Perfis: excluir apaga só a biblioteca daquele perfil', await page.evaluate(() => !localStorage.getItem('np:mylist@p2') && !!localStorage.getItem('np:mylist') && !!localStorage.getItem('np:assistidos')));
    // Classificação do perfil vale para as sugestões
    await page.evaluate(() => localStorage.setItem('np:settings', JSON.stringify({ maxCertification: '10' }))); await tab('para-voce', '.shelf:has-text("Novos episódios") .card'); await page.waitForTimeout(500);
    ok('Para você: perfil infantil não recebe título acima da idade', (await box.count()) === 0 && (await page.locator('.card[data-id^=movie-]').count()) === 0);
    ok('Para você: nenhuma chamada direta ao TMDB sai do aparelho', st.tmdb === 0, st.tmdb);
  }),
  scene('Links diretos', {}, async () => {
    const { directIds, checkLinks } = await import('../scripts/links-diretos.mjs');
    const row = (t, p, v) => ({ t: { value: t }, p: { value: 'http://www.wikidata.org/prop/direct/' + p }, v: { value: v } });
    const { links } = await directIds('movie', [1, 2], async () => Response.json({ results: { bindings: [row('1', 'P1874', '80100172'), row('1', 'P7595', '1WEuZ7H6y39v'), row('1', 'P13902', 'entity-9a136e06-852a-41bf-b71d-fa061cb43225'), row('2', 'P1874', 'x"><script>'), row('2', 'P7595', '1WEuZ7H6y39v')] } }));
    ok('Links diretos: usa o código mais novo e recusa o que foge do formato', JSON.stringify(links) === JSON.stringify({ 1: { netflix: '80100172', disney: 'entity-9a136e06-852a-41bf-b71d-fa061cb43225' }, 2: { disney: 'movies/wd/1WEuZ7H6y39v' } }), JSON.stringify(links));
    const list = [1, 2, 3, 4, 5].map((n) => ({ id: String(n), kind: 'movie', con: 'netflix', code: '8000000' + n })), url = (n) => 'https://www.netflix.com/title/8000000' + n;
    const seen = [], get = async (u) => { seen.push(u); const n = +u.slice(-1), r = new Response('', { status: { 1: 200, 2: 404, 3: 500, 4: 503 }[n] || 200 }); if (n === 5) Object.defineProperty(r, 'url', { value: 'https://www.netflix.com/br/' }); return r; };
    const { good, checked } = await checkLinks(list, { [url(4)]: { ok: true, at: 1 } }, { get });
    ok('Links diretos: página que não existe, sem resposta ou que cai no início fica fora', good.map((l) => l.id).sort().join() === '1,4' && checked[url(2)].ok === false && !checked[url(3)], good.map((l) => l.id).join());
    seen.length = 0; await checkLinks(list.slice(0, 2), checked, { get });
    ok('Links diretos: página conferida há pouco não é consultada de novo', seen.length === 0, seen.length);
  }),
  scene('Infantil', {}, async (page, st) => {
    // Catálogo com um filme de cada situação: livre, 16 anos e sem classificação
    const [L, A, U] = Object.keys(idx.movies), k = structuredClone(idx);
    for (const m of Object.values(k.movies)) m.cert = '';
    Object.assign(k.movies[L], { cert: 'L', title: 'Filme Livre' }); Object.assign(k.movies[A], { cert: '16', title: 'Filme Adulto' }); k.movies[U].title = 'Filme Sem Nota'; for (const i of [L, A, U]) k.movies[i].genre_ids = [16];
    // No catálogo simulado todas as séries são a mesma (500): aqui ela é de 16 anos, Bluey é livre e Heartland não tem classificação
    k.tv[500].cert = '16'; k.tv[501] = { ...k.tv[500], id: 501, name: 'Bluey', cert: 'L' }; k.tv[502] = { ...k.tv[500], id: 502, name: 'Heartland', cert: '' };
    Object.assign(k.tvByImdb, { tt7678620: 501, tt1094229: 502 });
    for (const s of Object.values(k.shelves)) s.unshift(+L, +A, +U);
    k.certs = { Sintel: 'L', BigBuckBunny_124: '14' };
    await page.route('**/data/tmdb/index.json', (r) => r.fulfill({ json: k }));
    await page.route('**/data/tmdb/movie/*.json', async (r) => { const id = r.request().url().match(/(\d+)\.json/)[1], c = k.movies[id]?.cert || '', b = JSON.parse(fs.readFileSync(path.join(root, `data/tmdb/movie/${id}.json`), 'utf8')); b.title = k.movies[id]?.title; b.release_dates = { results: [{ iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2020-01-01T00:00:00.000Z', certification: c }] }] }; r.fulfill({ json: b }); });
    const old = { id: 'src:https://archive.org/download/suddenly/x.mp4', t: 100, d: 900, title: 'Video do Adulto', href: '#/classico/suddenly', source: { src: 'media/teste-player.mp4' }, at: Date.now() };
    const people = { 1: { n: 'Pessoa Mista', p: '', a: [+L, +A, +U] }, 2: { n: 'Pessoa Adulta', p: '', a: [+A, +U] } };
    await page.route('**/data/tmdb/people.json', (r) => r.fulfill({ json: people }));
    await page.addInitScript((o) => {
      if (localStorage.getItem('np:profiles')) return;
      const set = (a, b) => localStorage.setItem(a, JSON.stringify(b));
      set('np:profiles', [{ id: 'p1', name: 'Adulto', cert: '18', kids: false }, { id: 'p2', name: 'Bia', cert: 'L', kids: true }]); set('np:profile', 'p2');
      // chave do TMDB do adulto neste aparelho: a criança continua no catálogo pronto
      set('np:settings', { maxCertification: 'L', tmdbKey: 'chave0123456789abcdef0123456789ab' });
      set('np:buscas', ['busca do Adulto']); set('np:assistidos', [{ id: 'movie-1', title: 'Lista do Adulto', kind: 'movie' }]); set('np:generos', [12, 28, 878, 18]); set('np:resume', [o]); set('np:historico', [o]); set('np:mylist', [{ id: 'movie-1', title: 'Lista do Adulto', kind: 'movie' }]); set('np:favoritos', [{ id: 'movie-1', title: 'Lista do Adulto', kind: 'movie' }]);
    }, old);
    const text = async (h, sel, ms = 700) => { await go(page, h); if (sel) await page.waitForSelector(sel); await page.waitForTimeout(ms); await page.waitForFunction(() => !document.querySelector('#main .skel')); return page.locator('#main').textContent(); };
    const cards = () => page.locator('#main .card').evaluateAll((l) => l.map((c) => c.dataset.id));
    await page.goto(base); await page.waitForSelector('#kids .card'); await page.waitForTimeout(800);
    const t0 = await page.locator('#main').textContent();
    ok('Infantil: início mostra só o que tem classificação permitida', t0.includes('Filme Livre') && !/Filme Adulto|Filme Sem Nota|Video do Adulto|TV ao vivo grátis/.test(t0) && st.tmdb === 0, t0.slice(0, 300));
    ok('Infantil: o início reúne os filmes de criança que tocam no app e os do catálogo', /Filmes de criança/.test(t0) && (await page.locator('[data-kids=here] .card').count()) >= 5 && (await page.locator('[data-kids=movies] .card').allTextContents()).every((x) => x.includes('Filme Livre')) && !/Estranho/.test(t0));
    ok('Infantil: TV ao vivo sai do menu', !(await page.locator('.mainnav [data-route=tv]').isVisible()));
    const g = await text('#/gratis', '#pd .card'), ids = await cards();
    ok('Infantil: filmes grátis só da seleção infantil ou com classificação livre', ids.includes('classic-Sintel') && ids.includes('classic-Caminandes1LlamaDrama') && !ids.some((i) => /TheStranger|suddenly|impact|doa_|humanbondage|serial-/.test(i)), ids.join());
    ok('Infantil: classificação oficial vale mais que a seleção', !ids.includes('classic-BigBuckBunny_124'));
    let bad = [];
    for (const h of ['#/classico/suddenly', '#/seriado/zorro-1937', '#/filme/' + A, '#/filme/' + U, '#/serie/tvm-1234', '#/serie/tmdbtv-500', '#/canal/cultura', '#/tv', '#/audio/dom_casmurro_2102_librivox', '#/audio/samba-da-minha-terra', '#/teste-player', '#/fontes']) if (!(await text(h, '#main .empty', 50)).includes('não está disponível no perfil infantil')) bad.push(h);
    ok('Infantil: endereço direto de conteúdo não permitido fica bloqueado', !bad.length, bad.join());
    bad = [];
    for (const h of ['#/filmes', '#/filmes/proximos', '#/filmes/populares', '#/series', '#/series/policiais', '#/em-alta', '#/lancamentos', '#/busca/filme', '#/busca/shameless', '#/busca', '#/busca/pessoa', '#/pessoa/1', '#/pessoa/2', '#/minha-lista', '#/minha-lista/para-voce', '#/minha-lista/assistidos', '#/minha-lista/gostos', '#/minha-lista/favoritos', '#/minha-lista/continuar', '#/minha-lista/historico']) { const x = await text(h, '', 900); if (/Filme Adulto|Filme Sem Nota|Pessoa Adulta|do Adulto|Busca shameless|Série do Dia|Chicago [PFM]|direto nos serviços/.test(x)) bad.push(h + ': ' + x.match(/Filme Adulto|Filme Sem Nota|Pessoa Adulta|do Adulto|Busca shameless|Série do Dia|Chicago [PFM]|direto nos serviços/)[0]); }
    ok('Infantil: listas, busca, histórico e "Continuar" sem nada do adulto ou sem classificação', !bad.length, bad.join(' | '));
    await text('#/series/familiares', '#s-body .card');
    ok('Infantil: série livre aparece; de 16 anos ou sem classificação, não', (await page.locator('#s-body .card .meta b').allTextContents()).join() === 'Bluey', await page.locator('#s-body .card .meta b').allTextContents());
    ok('Infantil: página da pessoa mostra só o título permitido', (await text('#/pessoa/1', '#main .card')).includes('Filme Livre') && (await cards()).length === 1);
    ok('Infantil: sugestões "Para você" só com títulos permitidos', await page.evaluate(async () => { const l = await (await import('./js/biblioteca.js')).forYou(); return l.every((x) => x.cert === 'L'); }));
    const r = await page.evaluate(async (o) => {
      const p = await import('./js/player.js'), G = await import('./js/pages.js'), out = [], open = () => { const x = !!document.querySelector('.player'); document.querySelector('.player')?.dispatchEvent(new CustomEvent('np:close')); return x; };
      await p.openPlayer({ src: 'media/teste-player.mp4' }, { title: 'x' }); out.push(open());
      await p.openPlayer({ src: 'media/teste-player.mp4' }, { title: 'x', cert: '12' }); out.push(open());
      G.openTrailer('abc', 'x', ''); out.push(open());
      await G.resumePlay(o); out.push(open());
      p.openPlayer({ src: 'media/teste-player.mp4' }, { title: 'x', cert: 'L' }); await new Promise((r) => setTimeout(r, 300)); out.push(open());
      return out.join();
    }, old);
    ok('Infantil: o player recusa o que não é permitido, por qualquer caminho', r === 'false,false,false,false,true', r);
    await text('#/classico/Caminandes1LlamaDrama', '#play'); await page.click('#play'); await playing(page); await page.evaluate(() => { document.querySelector('.player video').currentTime = 10; }); await page.waitForTimeout(400); await page.click('[data-a=back]');
    ok('Infantil: filme salvo pela criança aparece na biblioteca dela', await (async () => { await page.locator('.dinfo [data-save=fav]').click(); return /Llama Drama/.test(await text('#/minha-lista/favoritos', '.card')); })());
    ok('Infantil: filme permitido toca e entra no "Continuar" da criança', /Llama Drama/.test(await text('#/minha-lista/continuar', '.hrow')) && (await resumeOf(page)).some((x) => x.title === 'Video do Adulto'));
    await text('#/classico/Caminandes1LlamaDrama', '.dinfo a[target=_blank]'); await page.locator('.dinfo a[target=_blank]').first().click();
    ok('Infantil: sem PIN criado, não sai do app', page.context().pages().length === 1);
    await page.evaluate(async () => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nexus:1234')); localStorage.setItem('np:pin', JSON.stringify([...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''))); });
    await page.locator('.dinfo a[target=_blank]').first().click(); await page.waitForSelector('.modal.pin, .modal .pin'); await page.fill('#pin-in', '1234');
    const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('.modal .btn.gold')]); await pop.close();
    await go(page, '#/perfil'); await page.waitForSelector('#pin-in');
    ok('Infantil: sair do app pede o PIN e não destranca o perfil', true);
    await page.fill('#pin-in', '1234'); await page.click('.modal .btn.gold'); await page.waitForSelector('.profiles');
    await go(page, '#/gratis'); await page.waitForSelector('#pd .card'); await go(page, '#/perfil'); await page.waitForSelector('#pin-in');
    ok('Infantil: ao sair do Perfil, ele volta a pedir o PIN', true);
    await page.fill('#pin-in', '1234'); await page.click('.modal .btn.gold'); await page.click('[data-p=p1]');
    ok('Infantil: o adulto volta a ver tudo o que era dele', /Video do Adulto/.test(await text('#/minha-lista/continuar', '.hrow')) && /O Estranho/.test(await text('#/gratis', '#pd .card')) && (await page.locator('.mainnav [data-route=tv]').isVisible()));
  }),
  scene('Perfis na biblioteca', {}, async (page) => {
    const prof = () => page.evaluate(() => { const l = JSON.parse(localStorage.getItem('np:profiles')), id = JSON.parse(localStorage.getItem('np:profile') || '"p1"'); return l.find((p) => p.id === id); });
    await page.goto(base + '#/minha-lista'); await page.waitForSelector('.pstrip .prof.on');
    ok('Biblioteca: mostra os perfis e o botão para criar o de criança', (await page.locator('.pstrip .prof').count()) === 2 && await page.locator('#k-add').isVisible());
    await go(page, '#/minha-lista/infantil'); await page.waitForSelector('[data-kids=here] .card');
    const names = await page.locator('[data-kids=here] .card .meta b').allTextContents();
    ok('Biblioteca: aba "Filmes de criança" no perfil adulto reúne só a seleção infantil', names.includes('Big Buck Bunny') && !names.some((x) => /Estranho|Impacto|Sintel/.test(x)), names.join());
    await page.click('#k-add'); await page.fill('#k-name', 'Lia'); await page.click('.modal .btn.gold');
    ok('Perfil de criança: não é criado sem PIN', (await prof()).id === 'p1' && await page.locator('.modal').isVisible());
    await page.fill('#k-pin', '4321'); await page.click('.modal .btn.gold'); await page.waitForSelector('#kids .card');
    const k = await prof();
    ok('Perfil de criança: criado com um toque, livre, e abre nos filmes dela', k.name === 'Lia' && k.kids && k.cert === 'L' && (await page.locator('.phead h1').textContent()) === 'Filmes de criança' && (await page.locator('.who').textContent()) === 'L');
    await go(page, '#/minha-lista'); await page.waitForSelector('.pstrip .prof.on'); await page.click('.pstrip [data-p=p1]'); await page.waitForSelector('#pin-in');
    await page.fill('#pin-in', '1111'); await page.click('.modal .btn.gold'); await page.waitForSelector('#pin-err:not([hidden])');
    ok('Perfil de criança: PIN errado não troca de perfil', (await prof()).name === 'Lia');
    await page.fill('#pin-in', '4321'); await page.click('.modal .btn.gold'); await page.waitForFunction(() => !document.documentElement.classList.contains('infantil'));
    ok('Perfil de criança: com o PIN, volta ao perfil adulto', (await prof()).id === 'p1' && !(await page.locator('#k-add').count()));
    await page.click('.pstrip .prof.kid'); await page.waitForSelector('#kids .card');
    ok('Perfil de criança: abre a partir da biblioteca sem pedir PIN', (await prof()).name === 'Lia');
  }),
  scene('Pornografia', {}, async (page) => {
    await page.goto(base); await page.waitForSelector('.mainnav');
    const r = await page.evaluate(async () => { const s = await import('./js/sources.js'); return [s.okMovie({ adult: true }), s.okMovie({ softcore: true }), s.okMovie({ cert: '18' }), s.tvAllowed({ genres: ['Adult'] }), s.pornQuery('filme pornô'), s.pornQuery('xxx'), s.pornQuery('Uma Linda Mulher')].join(); });
    ok('Pornografia: fora de todos os perfis; filme comum de 18 anos continua', r === 'false,false,true,false,true,false,false', r);
    await go(page, '#/busca/porno'); await page.waitForSelector('#q-body .filters'); await page.waitForFunction(() => !document.querySelector('#q-body .skel'));
    ok('Pornografia: a pesquisa não oferece links para fora', !(await page.locator('#q-body').textContent()).includes('direto nos serviços'));
  }),
  scene('Avisos', {}, async (page) => {
    await page.addInitScript(() => { if (!localStorage.getItem('np:avisos')) localStorage.setItem('np:avisos', JSON.stringify([{ id: 'bra.1:1', title: 'Casa x Fora', league: 'Brasileirão', at: new Date(Date.now() + 10 * 60e3).toISOString() }, { id: 'bra.1:2', title: 'Longe', at: new Date(Date.now() + 5 * 3600e3).toISOString() }])); });
    await page.goto(base); await page.waitForSelector('.aviso');
    ok('Avisos: aparece 15 minutos antes, só do jogo que está perto', /Casa x Fora/.test(await page.locator('.aviso').textContent()) && (await page.locator('.aviso').count()) === 1);
    await page.click('.aviso [data-x]'); await page.evaluate(async () => (await import('./js/avisos.js')).alerts.check());
    ok('Avisos: o mesmo aviso não se repete', (await page.locator('.aviso').count()) === 0);
  }),
  scene('Abas no celular', {}, async (page) => {
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(base + '#/esportes/times'); await page.waitForSelector('.tab.on');
    ok('Esportes: abas não ficam umas sobre as outras no celular', await page.evaluate(() => { const r = [...document.querySelectorAll('.tab')].map((t) => t.getBoundingClientRect()); return [...document.querySelectorAll('.tab')].every((t, i) => t.scrollWidth <= t.clientWidth + 1 && (!i || r[i].left >= r[i - 1].right - 1)); }));
  }),
  scene('Meus vídeos', {}, async (page, st, ctx) => {
    await page.addInitScript(() => { if (!localStorage.getItem('np:profiles')) localStorage.setItem('np:profiles', JSON.stringify([{ id: 'p1', name: 'Família', cert: '14' }, { id: 'p2', name: 'Bia', cert: 'L', kids: true }, { id: 'p3', name: 'Ana', cert: '14' }])); });
    const sent = []; ctx.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
    const my = '#/minha-lista/meus-videos', open = async (h, sel) => { await go(page, '#/filmes'); await page.waitForSelector('.phead'); await go(page, h); await page.waitForSelector(sel); };
    const files = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('nexus-videos', 1); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').count(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }));
    const file = path.join(src, 'media/teste-player.mp4'), mp = (name, buffer = fs.readFileSync(file)) => ({ name, mimeType: 'video/mp4', buffer });
    await page.goto(base + '#/minha-lista'); await page.click('.tab:has-text("Meus vídeos")'); await page.waitForSelector('#v-add');
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.click('#v-add')]);
    await ch.setFiles([mp('Festa da vovó.mp4'), mp('estragado.mp4', Buffer.from('isto não é um vídeo'))]); await page.waitForSelector('#v-bad');
    ok('Meus vídeos: arquivo bom entra, com capa e duração; o estragado é recusado com o motivo', (await page.locator('.vrow').count()) === 1 && (await page.locator('.vrow img').count()) === 1 && /\d:\d\d · 1 MB/.test(await page.textContent('.vrow')) && /estragado\.mp4: .*MP4/.test(await page.textContent('#v-bad')), await page.textContent('#lib'));
    await page.setInputFiles('#v-in', mp('Festa da vovó.mp4')); await page.waitForSelector('#v-bad:has-text("Já está na lista")');
    ok('Meus vídeos: o mesmo arquivo não entra duas vezes', (await page.locator('.vrow').count()) === 1 && (await files()) === 1);
    await page.click('[data-ren]'); await page.fill('#v-name', 'Festa <b>2026</b>'); await page.click('.modal .btn.gold'); await page.waitForSelector('.vrow:has-text("Festa <b>2026</b>")');
    ok('Meus vídeos: muda o nome', true);
    await page.reload(); await page.waitForSelector('.vrow'); await page.click('[data-v]'); await playing(page);
    ok('Meus vídeos: toca depois de fechar e abrir o app, sem oferecer envio para a TV', (await srcOf(page)).startsWith('blob:') && !(await page.locator('.player [data-a=tv]').count()));
    await page.click('.player [data-a=source]'); ok('Meus vídeos: o player diz que o arquivo não sai do aparelho', /Meus vídeos.*nunca enviado/s.test(await page.textContent('.pl-menu'))); await page.click('.pl-menu [data-pick=x]');
    await page.evaluate(() => { document.querySelector('.player video').currentTime = 10; }); await page.waitForTimeout(400); await page.click('.player [data-a=back]');
    await page.reload(); await open('#/minha-lista/continuar', '.hplay'); await page.click('.hplay'); await playing(page);
    ok('Meus vídeos: "Continuar assistindo" volta ao ponto depois de reabrir o app', (await vt(page)) > 9, await vt(page));
    await page.click('.player [data-a=back]');
    // Perfil infantil e outro perfil
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem('np:historico'))[0].id.slice(8));
    const use = (p) => page.evaluate((x) => { localStorage.setItem('np:profile', JSON.stringify(x)); }, p);
    await use('p2'); await open(my, '#lib .empty');
    ok('Meus vídeos: perfil infantil não vê a aba, nem pelo endereço, nem toca', !(await page.locator('.tab:has-text("Meus vídeos")').count()) && /perfil infantil/.test(await page.textContent('#lib')) && !(await page.locator('#v-add, .vrow').count()) && await page.evaluate(async (v) => { await (await import('./js/meus-videos.js')).playVideo(v); return !document.querySelector('.player'); }, id));
    await use('p3'); await open(my, '#v-add');
    ok('Meus vídeos: cada perfil tem os seus', !(await page.locator('.vrow').count()));
    await page.setInputFiles('#v-in', mp('Da Ana.mp4')); await page.waitForSelector('.vrow'); const two = await files();
    await go(page, '#/perfil'); await page.waitForSelector('#p-del'); await page.click('#p-del'); await page.click('#p-del'); await page.waitForFunction(() => !document.querySelector('.prof[data-p=p3]')); await page.waitForTimeout(300);
    ok('Meus vídeos: excluir o perfil apaga só os vídeos dele', two === 2 && (await files()) === 1, await files());
    await open(my, '.vrow'); await page.click('[data-del]'); const kept = await files(); await page.click('[data-del]'); await page.waitForSelector('#lib .empty');
    ok('Meus vídeos: tirar pede confirmação, apaga a cópia e limpa o histórico', kept === 1 && (await files()) === 0 && !(await resumeOf(page)).length && !(await page.evaluate(() => JSON.parse(localStorage.getItem('np:historico')).length)));
    ok('Meus vídeos: nada foi enviado para fora do aparelho', !sent.length, sent.join());
    await page.addInitScript(() => { window.NexusAndroid = { isApp: () => true }; }); await page.reload(); await page.waitForSelector('#lib .notice');
    ok('Meus vídeos: app Android antigo avisa para atualizar', /versão mais nova/.test(await page.textContent('#lib')) && !(await page.locator('#v-add').count()));
  }),
  scene('Campeonatos', {}, async (page) => {
    await page.goto(base + '#/esportes/campeonatos'); await page.locator('[data-lg="uefa.champions"]').click();
    await page.waitForSelector('.ggrid');
    ok('Esportes: "Ver jogos" abre só o campeonato escolhido', (await page.locator('.sect h2').allTextContents()).join() === 'UEFA Champions League', await page.locator('.sect h2').allTextContents());
    await go(page, '#/canal/globo'); await page.waitForSelector('.chhead');
    ok('TV: canal que abre fora do app não mostra botão de PLAY', !(await page.locator('.chhead .acts').textContent()).includes('▶'));
  }),
  scene('Chave', { settings: { tmdbKey: '' } }, async (page) => {
    await page.goto(base + '#/filmes'); await page.waitForSelector('#s-populares .card');
    ok('Configurações: chave vazia salva no aparelho não desliga os filmes', (await page.locator('#s-populares').count()) === 1);
  }),
  scene('Puxar', { device: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }, async (page, st, ctx) => {
    const cdp = await ctx.newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const drag = async (dx, dy, during) => { await touch('touchStart', 195, 300); for (let i = 1; i <= 10; i++) { await touch('touchMove', 195 + dx * i / 10, 300 + dy * i / 10); await page.waitForTimeout(16); } const r = await during?.(); await touch('touchEnd'); await page.waitForTimeout(400); return r; };
    const tip = () => page.locator('#puxar.on').innerText().catch(() => ''), mark = () => page.evaluate(() => { window.antes = 1; }), same = () => page.evaluate(() => window.antes === 1);
    const shown = () => page.locator('#puxar.on').count();
    await page.goto(base + '#/esportes/hoje'); await page.waitForSelector('.game'); await page.waitForTimeout(800); await mark();
    await drag(0, 60); ok('Puxar: um puxão curto não atualiza', (await same()) && !(await shown()));
    await drag(-200, 40); ok('Puxar: arrastar para o lado não atualiza', (await same()) && !(await shown()));
    await page.evaluate(() => { document.body.style.minHeight = '3000px'; window.scrollTo(0, 600); }); await page.waitForTimeout(200);
    await drag(0, 200); ok('Puxar: no meio da página o gesto só rola a tela', (await same()) && (await page.evaluate(() => scrollY)) < 600);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
    const espn = st.espn, text = await drag(0, 220, async () => { const t = await tip(); if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'puxar.png') }); return t; });
    await page.waitForFunction(() => !window.antes); await page.waitForSelector('.game'); await page.waitForTimeout(500);
    ok('Puxar: avisa, recarrega na mesma página e busca dados novos', text === 'Solte para atualizar' && (await page.evaluate(() => location.hash)) === '#/esportes/hoje' && st.espn > espn, `${text} ${espn} ${st.espn}`);
    // Música tocando minimizada: a página se renova sem cortar o som
    await mark(); await page.evaluate(() => { const p = document.createElement('div'); p.className = 'player mini'; document.body.append(p); });
    const before = st.espn; await drag(0, 220); await page.waitForTimeout(800);
    ok('Puxar: com música tocando, atualiza sem recarregar o app', (await same()) && st.espn > before && !(await shown()) && (await page.locator('.game').count()) > 0);
    await page.evaluate(() => { document.querySelector('.player.mini').className = 'modal'; });
    await drag(0, 220); ok('Puxar: com uma janela aberta não atualiza', (await same()) && !(await shown()));
    await page.evaluate(() => document.querySelector('.modal').remove()); await ctx.setOffline(true); await drag(0, 220);
    ok('Puxar: sem internet avisa e mantém a tela', (await same()) && (await page.locator('#toast').innerText()).includes('Sem internet') && (await page.locator('.game').count()) > 0);
    await ctx.setOffline(false); await page.goto(base + '?tv=1#/'); await page.waitForSelector('.mainnav', { state: 'attached' });
    ok('Puxar: na TV o gesto não existe', !(await page.locator('#puxar').count()));
  }),
  scene('Compartilhar', { device: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36' } }, async (page) => {
    const shot = (n) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, n + '.png') });
    await page.addInitScript(() => { navigator.share = async (d) => { window.enviado = d; if (window.desistir) throw new DOMException('', 'AbortError'); if (window.semMenu) throw new Error('x'); }; });
    await page.goto(base); await page.waitForSelector('#main .card'); await shot('inicio-celular');
    await page.click('#ab-share');
    ok('Compartilhar: no celular abre o menu do aparelho com o link do app', (await page.evaluate(() => window.enviado?.url)) === 'https://renersouza201375-jpg.github.io/nexus-play/' && !(await page.locator('.modal').count()));
    await page.evaluate(() => { window.desistir = 1; }); await page.click('#ab-share'); await page.waitForTimeout(100);
    ok('Compartilhar: desistir não abre outra janela', !(await page.locator('.modal').count()));
    await page.evaluate(() => { window.desistir = 0; window.semMenu = 1; }); await page.click('#ab-share'); await page.waitForSelector('#sh-copy');
    ok('Compartilhar: sem o menu do aparelho, oferece copiar e WhatsApp', (await page.inputValue('#sh-link')).endsWith('/nexus-play/') && (await page.locator('.mbox a').getAttribute('href')).startsWith('https://wa.me/?text='));
    await shot('compartilhar'); await page.click('#sh-copy'); await page.waitForSelector('#toast.on');
    ok('Compartilhar: Copiar link avisa', (await page.locator('#toast').innerText()) === 'Link copiado', await page.locator('#toast').innerText());
    await page.click('.modal .x');
    await page.click('.appbar a'); await page.waitForSelector('.dl details[open]'); await shot('baixar-celular');
    ok('Baixar: no Android mostra primeiro o arquivo do Android', (await page.locator('.dl details').first().getAttribute('data-way')) === 'android' && (await page.locator('.dl details[open] .btn').getAttribute('href')).endsWith('/nexus-play-tv.apk'));
    ok('Baixar: a página cabe na tela do celular', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => localStorage.setItem('np:profiles', JSON.stringify([{ id: 'p1', name: 'Ana', cert: 'L', kids: true }]))); await page.reload(); await page.waitForSelector('.empty');
    ok('Perfil infantil: sem compartilhar e sem baixar', !(await page.locator('.appbar').isVisible()) && !(await page.locator('.dl').count()));
    await page.evaluate(() => localStorage.clear()); await page.goto(base + '?tv=1#/'); await page.waitForSelector('.mainnav', { state: 'attached' });
    ok('TV: sem os botões de compartilhar e baixar', !(await page.locator('.appbar').count()));
  }),
  scene('No app', {}, async (page) => {
    await page.addInitScript(() => { window.NexusAndroid = { isApp: () => true }; });
    await page.goto(base + '#/filmes'); await page.waitForSelector('#ab-share');
    ok('Baixar: quem já está no aplicativo só vê Compartilhar', !(await page.locator('.appbar a').count()));
  }),
  scene('Baixar iPhone', { device: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1' } }, async (page) => {
    await page.goto(base + '#/baixar'); await page.waitForSelector('.dl details[open]');
    ok('Baixar: no iPhone ensina pelo Safari, sem oferecer o arquivo do Android', (await page.locator('.dl details[open]').innerText()).includes('Adicionar à Tela de Início') && !(await page.locator('.dl details[open] a').count()));
  }),
  scene('Baixar computador', {}, async (page) => {
    await page.goto(base + '#/baixar'); await page.waitForSelector('.dl details[open]');
    ok('Baixar: no computador começa pelo passo a passo do computador', (await page.locator('.dl details[open]').getAttribute('data-way')) === 'pc');
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'baixar-pc.png') });
  }),
  scene('Offline', { sw: true }, async (page, st, ctx) => {
    await page.goto(base); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('.mainnav');
    await page.evaluate(() => fetch('data/nao-existe.json')); await page.waitForTimeout(500);
    ok('Cache: página de erro (404) não é guardada', !(await page.evaluate(() => caches.match('data/nao-existe.json'))));
    await ctx.setOffline(true);
    await page.goto(base + '?tv=1#/dominio-publico'); await page.waitForSelector('#pd .card');
    ok('Offline: app abre (também no modo TV) e lista os clássicos', (await page.locator('#pd .card').count()) >= 20);
  }),
]);
await browser.close(); server.close(); fs.rmSync(root, { recursive: true, force: true });
for (const [c, n, i] of results) console.log((c ? 'PASSOU' : 'FALHOU').padEnd(7), n, i && !c ? '— ' + i : '');
const fail = results.filter((r) => !r[0]).length;
console.log(`\n${results.length - fail}/${results.length} verificações passaram.`);
process.exit(fail ? 1 : 0);
