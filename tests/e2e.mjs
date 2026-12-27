// Teste de navegação completo em celular, tablet, computador e TV (controle remoto).
// Uso: node tests/e2e.mjs   (sobe um servidor local e usa dados simulados de tests/fixtures.mjs)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { handler } from './fixtures.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const shots = process.env.SHOTS || path.join(root, 'tests', 'screens');
fs.mkdirSync(shots, { recursive: true });

const results = [];
const ok = (name, cond, info = '') => { results.push([cond ? 'PASSOU' : 'FALHOU', name, info]); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function setup(device) {
  const ctx = await browser.newContext({ ...device, serviceWorkers: 'block' });
  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    // Os testes usam dados simulados fixos, não os arquivos reais gerados pelo processo automático
    if (url.startsWith(base + 'data/series-cache.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    if (url.startsWith(base + 'data/netflix-top10-br.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ week: '2026-12-13', films: [{ rank: 1, show_title: 'Filme Top' }], tv: [{ rank: 1, show_title: 'The Chosen' }, { rank: 2, show_title: 'Lost in Space' }] }) });
    if (url.startsWith(base + 'data/live.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ channels: Object.fromEntries(['UCvdwhh_fDyWccR42-rReZLw', 'UCP391YRAjSOdM_bwievgaZA', 'UCjOJvvYe6tyEHY21OD33h8A', 'UCSv9d0kQegylHWpP83jWSQg', 'UCLgti7NuK0RuW9wty-fxPjQ', 'UCZiYbVptd3PVPf4f6eR6UaQ'].map((c, i) => [c, { video: 'aaaaaaaaaa' + i, embed: true }])) }) });
    if (url.startsWith(base)) return route.continue();
    if (url.includes('fonts.g')) return route.fulfill({ status: 200, body: '', contentType: 'text/css' });
    if (url.includes('iframe_api')) return route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.YT={Player:function(el,o){var s=1,t=0;setTimeout(function(){o.events.onReady()},50);return{playVideo(){s=1},pauseVideo(){s=2},getPlayerState(){return s},getCurrentTime(){return t+=.5},getDuration(){return 120},seekTo(x){t=x},getVideoLoadedFraction(){return .5},getVolume(){return 50},setVolume(){},isMuted(){return false},mute(){},unMute(){},loadModule(){},unloadModule(){},setOption(){},destroy(){}}}};setTimeout(function(){window.onYouTubeIframeAPIReady()},10);' });
    const h = handler(url);
    if (!h) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: h.type || 'application/json', body: h.body || JSON.stringify(h.json) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { ctx, page, errors };
}

const DEVICES = {
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  computador: { viewport: { width: 1440, height: 900 } },
};
const ROUTES = [['inicio', '#/'], ['filmes', '#/filmes'], ['series', '#/series'], ['tv', '#/tv'], ['esportes', '#/esportes'], ['lancamentos', '#/lancamentos'], ['minha-lista', '#/minha-lista']];

await Promise.all(Object.entries(DEVICES).map(async ([dname, dev]) => {
  const { ctx, page, errors } = await setup(dev);
  page.setDefaultTimeout(8000);
  try {
  await page.goto(base);
  await page.evaluate(() => localStorage.setItem('np:settings', JSON.stringify({ tmdbKey: 'chave-de-teste-0123456789abcdef01' })));
  for (const [id, hash] of ROUTES) {
    await page.goto(base + hash);
    await page.waitForTimeout(id === 'series' ? 3500 : 1800);
    const h1 = await page.locator('h1').first().textContent().catch(() => '');
    const cards = await page.locator('.card, .channel, .game').count();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    ok(`${dname}: página ${id} abre com conteúdo`, cards > 0 || id === 'minha-lista', `${cards} itens, título "${(h1 || '').trim()}"`);
    ok(`${dname}: página ${id} sem rolagem lateral`, !overflow);
    await page.screenshot({ path: path.join(shots, `${dname}-${id}.png`) });
  }
  // menu: navegação real
  if (dev.viewport.width <= 860) {
    await page.goto(base + '#/');
    await page.waitForTimeout(800);
    await page.click('.bottomnav a[data-route=filmes]');
    await page.waitForTimeout(800);
    ok(`${dname}: menu inferior abre Filmes`, (await page.locator('h1').first().textContent()).includes('Filmes'));
    const toque = await page.evaluate(() => { const r = document.querySelector('#more').getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { alvo: h?.closest('#more') ? 'more' : h?.outerHTML.slice(0, 80), r: [r.x, r.y, r.width, r.height].map(Math.round), tela: [innerWidth, innerHeight, visualViewport.width, visualViewport.scale, document.documentElement.scrollWidth, document.documentElement.clientWidth] }; });
    ok(`${dname}: botão Mais pode ser tocado`, toque.alvo === 'more', JSON.stringify(toque));
    await page.click('#more');
    await page.click('#sheet a[data-route=tv]');
    await page.waitForTimeout(800);
    ok(`${dname}: menu "Mais" abre TV ao vivo`, (await page.locator('h1').first().textContent()).includes('TV'));
  } else {
    await page.goto(base + '#/');
    await page.waitForTimeout(800);
    for (const [id] of ROUTES.slice(1)) {
      await page.click(`.mainnav a[data-route="${id}"]`);
      await page.waitForTimeout(600);
      ok(`${dname}: menu principal abre ${id}`, (await page.evaluate(() => location.hash)).includes(id === 'inicio' ? '' : id));
    }
  }
  // filtros de filmes
  await page.goto(base + '#/filmes');
  await page.waitForTimeout(1500);
  await page.click('.chip[data-cat=comedia]');
  await page.waitForTimeout(1000);
  ok(`${dname}: filtro de categoria em Filmes`, (await page.locator('.gtitle').textContent()).includes('Comédia'));
  if (await page.locator('.ftoggle').first().isVisible()) await page.locator('.ftoggle').first().click();
  await page.selectOption('#f-avail', 'sub');
  await page.waitForTimeout(800);
  ok(`${dname}: filtro de disponibilidade em Filmes`, (await page.locator('.grid .card').count()) > 0);
  // abrir card de filme
  await page.locator('.grid .card').first().click();
  await page.waitForTimeout(1200);
  ok(`${dname}: card abre ficha do filme`, (await page.evaluate(() => location.hash)).startsWith('#/filme/') && (await page.locator('.detail h1').count()) === 1);
  ok(`${dname}: filme em cartaz mostra "Consultar sessões" e não "Assistir"`, (await page.locator('.dinfo').textContent()).includes('Consultar sessões') || (await page.locator('.badge.big').textContent()).includes('assinatura'));
  // trailer no player
  await page.click('#trailer');
  await page.waitForTimeout(800);
  ok(`${dname}: trailer abre player com controles`, (await page.locator('.player .pl-bar').count()) === 1);
  await page.click('.player [data-a=play]');
  await page.click('.player [data-a=back]');
  ok(`${dname}: player fecha e volta à ficha`, (await page.locator('.player').count()) === 0);
  // minha lista
  await page.click('.dinfo [data-save=list]');
  await page.goto(base + '#/minha-lista');
  await page.waitForTimeout(500);
  ok(`${dname}: item salvo aparece em Assistir depois`, (await page.locator('.grid .card').count()) === 1);
  // série
  await page.goto(base + '#/series/chicago');
  await page.waitForSelector('.grid .card:not(.skel .card)', { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(500);
  const chicago = await page.locator('.grid .card').allTextContents();
  ok(`${dname}: prateleira Chicago tem Fire, P.D. e Med`, ['Chicago Fire', 'Chicago P.D.', 'Chicago Med'].every((t) => chicago.join('|').includes(t)), chicago.length + ' cards');
  await page.locator('.grid .card').first().click();
  await page.waitForSelector('.ep', { timeout: 25000 }).catch(() => {});
  ok(`${dname}: ficha da série com temporadas e episódios`, (await page.locator('#season option').count()) >= 1 && (await page.locator('.ep').count()) > 0);
  ok(`${dname}: ficha da série com elenco`, (await page.locator('.person').count()) > 0);
  // esportes
  await page.goto(base + '#/esportes/aovivo');
  await page.waitForTimeout(1500);
  ok(`${dname}: aba Ao vivo destaca jogo em andamento`, (await page.locator('.game.is-live').count()) > 0);
  await page.goto(base + '#/esportes/hoje');
  await page.waitForTimeout(1200);
  await page.click('.chip[data-g=champions]');
  const leagues = await page.locator('.sect h2').allTextContents();
  ok(`${dname}: filtro Champions League em Esportes`, leagues.length > 0 && leagues.every((t) => /UEFA/.test(t)), leagues.join(', '));
  // TV
  await page.goto(base + '#/tv');
  await page.waitForTimeout(1000);
  await page.click('.chip[data-cat=publicos]');
  ok(`${dname}: filtro de categoria em TV ao vivo`, (await page.locator('.sect h2').allTextContents()).join() === 'Públicos e educativos');
  await page.locator('.channel').first().click();
  await page.waitForTimeout(800);
  ok(`${dname}: canal abre página com transmissão oficial`, await (async () => { const b = page.locator('.chhead .btn.gold').first(); const live = await b.getAttribute('data-live'); const href = await b.getAttribute('href'); return live !== null || (href || '').startsWith('https://'); })());
  // busca global
  await page.goto(base + '#/');
  await page.waitForTimeout(500);
  await page.fill('#gq', 'Globo');
  await page.press('#gq', 'Enter');
  await page.waitForSelector('#q-body .gtitle, #q-body .empty', { timeout: 25000 }).catch(() => {});
  const nCh = await page.locator('#q-body .channel').count(), nCard = await page.locator('#q-body .card').count();
  ok(`${dname}: busca global encontra canais e títulos`, nCh > 0 && nCard > 0, `${nCh} canais, ${nCard} títulos, ${await page.evaluate(() => location.hash)}`);
  } catch (e) { ok(`${dname}: fluxo completo sem travar`, false, e.message.split('\n').slice(0, 14).join(' / ')); }
  ok(`${dname}: sem erros de JavaScript`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}));

// ---------- TV: só controle remoto ----------
{
  const { ctx, page, errors } = await setup({ viewport: { width: 1920, height: 1080 }, userAgent: 'Mozilla/5.0 (Linux; Android 12; Android TV) NexusPlayTV/1.0' });
  await page.goto(base);
  await page.evaluate(() => localStorage.setItem('np:settings', JSON.stringify({ tmdbKey: 'chave-de-teste-0123456789abcdef01' })));
  await page.goto(base + '#/');
  await page.waitForTimeout(2500);
  ok('TV: modo TV ativado automaticamente', await page.evaluate(() => document.documentElement.classList.contains('tv')));
  await page.screenshot({ path: path.join(shots, 'tv-inicio.png') });
  const active = () => page.evaluate(() => { const a = document.activeElement; return a ? (a.className || a.tagName) + ' ' + (a.getAttribute('href') || a.textContent.trim().slice(0, 30)) : ''; });
  ok('TV: algo recebe foco ao abrir', (await active()).length > 2, await active());
  // ir ao menu lateral e abrir Filmes
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  const onMenu = await page.evaluate(() => !!document.activeElement.closest('.top'));
  ok('TV: seta esquerda leva ao menu lateral', onMenu, await active());
  let found = false;
  for (let i = 0; i < 12 && !found; i++) { if ((await active()).includes('#/filmes')) found = true; else await page.keyboard.press('ArrowDown'); }
  if (!found) for (let i = 0; i < 12 && !found; i++) { if ((await active()).includes('#/filmes')) found = true; else await page.keyboard.press('ArrowUp'); }
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2000);
  ok('TV: OK no menu abre Filmes', (await page.evaluate(() => location.hash)) === '#/filmes', await page.evaluate(() => location.hash));
  // descer até um card e abrir
  for (let i = 0; i < 6; i++) { if ((await active()).startsWith('card')) break; await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150); }
  ok('TV: setas chegam aos cards', (await active()).startsWith('card'), await active());
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(shots, 'tv-filmes-foco.png') });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  ok('TV: OK no card abre a ficha', (await page.evaluate(() => location.hash)).startsWith('#/filme/'));
  await page.screenshot({ path: path.join(shots, 'tv-ficha.png') });
  // trailer via teclado
  const hasTrailer = await page.locator('#trailer').count();
  if (hasTrailer) {
    await page.focus('#trailer'); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
    ok('TV: player abre pelo controle', (await page.locator('.player').count()) === 1);
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
    await page.screenshot({ path: path.join(shots, 'tv-player.png') });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok('TV: voltar fecha o player', (await page.locator('.player').count()) === 0);
  }
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  ok('TV: voltar retorna à tela anterior', (await page.evaluate(() => location.hash)) === '#/filmes', await page.evaluate(() => location.hash));
  const back = await page.evaluate(() => { location.hash = '#/'; return new Promise((r) => setTimeout(() => r(window.NexusBack()), 800)); });
  ok('TV: voltar na tela inicial devolve controle ao app Android (sair)', back === false);
  // esportes na TV
  await page.goto(base + '?tv=1#/esportes/hoje'); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(shots, 'tv-esportes.png') });
  ok('TV: sem erros de JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

// ---------- Assistir dentro do app (canais oficiais e clássicos) e área do responsável escondida ----------
{
  const { ctx, page, errors } = await setup({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  try {
    await page.goto(base + '#/');
    await page.waitForSelector('.live-tile', { timeout: 15000 });
    ok('App: início mostra TV ao vivo grátis no app', (await page.locator('.live-tile').count()) >= 5);
    ok('App: início mostra clássicos grátis', (await page.locator('.card[href^="#/classico/"]').count()) >= 5);
    ok('App: rodapé não mostra configurações', (await page.locator('.foot a[href="#/config"], #tvtoggle').count()) === 0);
    await page.locator('.live-tile').first().click(); await page.waitForTimeout(600);
    ok('App: canal ao vivo abre no player do app', (await page.locator('.player.is-live').count()) === 1);
    await page.click('.player [data-a=back]');
    await page.goto(base + '#/classico/gullivers_travels1939'); await page.waitForTimeout(800);
    ok('App: ficha do clássico com botão Assistir agora', (await page.locator('#play').count()) === 1);
    await page.click('#play'); await page.waitForTimeout(500);
    ok('App: clássico toca no player do app', (await page.locator('.player video').count()) === 1);
    await page.click('.player [data-a=full]'); await page.waitForTimeout(500);
    ok('Player: botão Tela cheia coloca o player em tela cheia', await page.evaluate(() => !!document.fullscreenElement && document.fullscreenElement.classList.contains('player')));
    await page.click('.player [data-a=full]'); await page.waitForTimeout(400);
    ok('Player: Tela cheia sai da tela cheia', await page.evaluate(() => !document.fullscreenElement));
    await page.click('.player [data-a=back]');
    await page.goto(base + '#/canal/cnnbrasil'); await page.waitForTimeout(800);
    ok('App: página do canal tem Assistir ao vivo aqui', (await page.locator('.chhead [data-live]').count()) === 1);
    await page.goto(base + '#/canal/globo'); await page.waitForTimeout(800);
    ok('App: canal sem transmissão aberta mantém só o link oficial', (await page.locator('.chhead [data-live]').count()) === 0);
    await page.goto(base + '#/dominio-publico'); await page.waitForSelector('#pd .card');
    ok('App: página Domínio público lista os filmes', (await page.locator('#pd .card').count()) >= 20);
    ok('App: depois de 1955, só filmes com licença livre', await page.evaluate(async () => { const { films } = await (await fetch('data/classics.json')).json(); const { items } = await (await fetch('data/sources.json')).json(); return films.every((f) => f.licenca === 'cc' ? f.credito && /creativecommons\.org\/(licenses\/by(-nd|-sa)?|publicdomain\/zero)\//.test(items[f.id].license) : f.year <= 1955 && /publicdomain/.test(items[f.id].license)); }));
    await page.click('.chip[data-g="curtas"]'); await page.waitForTimeout(300);
    const nCurtas = await page.locator('#pd .card').count();
    ok('App: filtro Curtas funciona', nCurtas >= 15 && nCurtas < 80);
    await page.goto(base + '#/seriado/zorro-1937'); await page.waitForSelector('.ep.playable');
    ok('Status: seriado mostra DISPONÍVEL PARA ASSISTIR e GRATUITO', (await page.locator('.status .st-watch').count()) === 1 && (await page.locator('.status .st-free').count()) === 1);
    ok('Série: seriado lista os 12 capítulos', (await page.locator('.ep.playable').count()) === 12);
    await page.locator('.ep.playable').nth(2).click(); await page.waitForTimeout(500);
    ok('Série: capítulo escolhido abre no player', (await page.locator('.player video').count()) === 1 && /cap\. 3/.test(await page.locator('.player h3').textContent()));
    ok('Série: player aponta para o vídeo do capítulo certo', /zorro_rides_again_ep3\/ep3(_512kb)?\.mp4$/.test(await page.locator('.player video').getAttribute('src')));
    await page.click('.player [data-a=back]');
    await page.goto(base + '#/classico/gullivers_travels1939'); await page.waitForTimeout(600);
    ok('Status: clássico mostra DISPONÍVEL PARA ASSISTIR', (await page.locator('.status .st-watch').count()) === 1);
    await page.goto(base + '#/busca/zorro'); await page.waitForSelector('#q-body .card[href]', { timeout: 15000 }).catch(() => {});
    ok('Busca: encontra o seriado que toca no app', (await page.locator('.card[href="#/seriado/zorro-1937"]').count()) === 1, (await page.locator('#q-body').innerHTML()).slice(0, 300));
    await page.goto(base + '#/dominio-publico'); await page.waitForSelector('#pd .card');
    ok('Grátis: mostra os seriados', (await page.locator('.card[href^="#/seriado/"]').count()) === 4);
    await page.goto(base + '#/perfil'); await page.waitForTimeout(400);
    ok('App: área do responsável fica dentro de Perfil', (await page.locator('a[href="#/config"]').count()) === 1);
  } catch (e) { ok('App: fluxo completo sem travar', false, e.message.split('\n')[0]); }
  ok('App: sem erros de JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

// ---------- Faixa etária da Google Play (sinal entregue pelo app Android) ----------
{
  const { ctx, page, errors } = await setup({ viewport: { width: 1920, height: 1080 }, userAgent: 'Mozilla/5.0 (Linux; Android 12; Android TV) NexusPlayTV/1.0' });
  page.setDefaultTimeout(8000);
  try {
    await page.goto(base);
    await page.evaluate(() => localStorage.setItem('np:settings', JSON.stringify({ tmdbKey: 'chave-de-teste-0123456789abcdef01' })));
    await page.goto(base + '#/filme/1203');
    await page.waitForTimeout(1200);
    ok('Idade: sem sinal, filme 12 anos pode ser assistido', !(await page.locator('.dinfo').textContent()).includes('fora da curadoria'));
    await page.evaluate(() => window.NexusAgeSignal({ status: 'shared', lower: 0, upper: 12 }));
    await page.waitForTimeout(1200);
    ok('Idade: até 12 anos bloqueia filme classificado 12', (await page.locator('.dinfo').textContent()).includes('fora da curadoria'));
    await page.evaluate(() => window.NexusAgeSignal({ status: 'not_shared' }));
    await page.goto(base + '#/perfil'); await page.waitForTimeout(600);
    ok('Idade: resposta sem compartilhamento mantém a proteção anterior', (await page.locator('.notice.age').textContent()).includes('0 a 12 anos'));
    ok('Idade: perfil não permite escolher classificação acima do limite', await page.evaluate(() => [...document.querySelector('#p-cert').options].find((o) => o.text === '14').disabled));
    await page.goto(base + '#/config'); await page.waitForTimeout(500);
    ok('Idade: configurações respeitam o limite', await page.evaluate(() => [...document.querySelector('#cfg-cert').options].find((o) => o.text === '12').disabled));
    await page.screenshot({ path: path.join(shots, 'tv-idade-config.png') });
    await page.evaluate(() => window.NexusAgeSignal({ status: 'shared', lower: 18, upper: null }));
    await page.goto(base + '#/filme/1203'); await page.waitForTimeout(1200);
    ok('Idade: 18+ volta a valer a classificação do perfil', !(await page.locator('.dinfo').textContent()).includes('fora da curadoria'));
    // PIN continua funcionando junto
    await page.evaluate(() => window.NexusAgeSignal({ status: 'shared', lower: 13, upper: 15 }));
    await page.goto(base + '#/perfil'); await page.waitForTimeout(600);
    await page.fill('#p-pin', '1234'); await page.click('#p-form .btn.gold'); await page.waitForTimeout(500);
    await page.goto(base + '#/config'); await page.waitForTimeout(500);
    ok('Idade: PIN continua exigido nas configurações', (await page.locator('.modal.pin, .modal .pin').count()) === 1);
  } catch (e) { ok('Idade: fluxo completo sem travar', false, e.message.split('\n')[0]); }
  ok('Idade: sem erros de JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();
server.close();
const fail = results.filter((r) => r[0] === 'FALHOU');
for (const r of results) console.log(r[0].padEnd(7), r[1], r[2] ? '— ' + r[2] : '');
console.log(`\n${results.length - fail.length}/${results.length} verificações passaram.`);
process.exit(fail.length ? 1 : 0);
